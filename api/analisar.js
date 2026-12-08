
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Use POST."
    });
  }

  const startTime = Date.now();

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "A chave GEMINI_API_KEY não foi encontrada na Vercel."
      });
    }

    const { image, mimeType } = req.body || {};

    if (!image || !mimeType) {
      return res.status(400).json({
        error: "Envie uma imagem e seu formato."
      });
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return res.status(400).json({
        error: "Formato inválido. Use JPG, PNG ou WEBP."
      });
    }

    const base64 = image.replace(
      /^data:image\/\w+;base64,/,
      ""
    );

    if (base64.length > 3500000) {
      return res.status(413).json({
        error: "Imagem muito grande. Envie uma imagem menor."
      });
    }

    const prompt = `
Você é um sistema especializado em leitura de tabelas de resultados de Free Fire.

Sua tarefa é identificar os JOGADORES, suas GUILDAS e suas estatísticas.

IMPORTANTE SOBRE AS IMAGENS:

Os prints podem ter:
- Diferentes resoluções.
- Diferentes tamanhos.
- Diferentes proporções.
- Diferentes cortes.
- Diferentes escalas.
- Diferentes posições dos elementos.
- Interface parcialmente visível.

NUNCA presuma que os nomes estão em uma posição fixa.
Analise cada imagem individualmente.
Adapte a leitura ao tamanho e à organização visual de cada print.

IDENTIFICAÇÃO DOS JOGADORES:

1. Identifique o nome na área destinada ao jogador.
2. Preserve o texto exatamente como aparece.
3. Não misture o nome com a guilda.
4. Não invente letras que não estejam visíveis.
5. Se o nome estiver parcialmente cortado ou passando por animação, registre somente o trecho que conseguir ler com segurança.
6. Não tente completar automaticamente nomes cortados.

IDENTIFICAÇÃO DAS GUILDAS:

1. Em alguns prints, a guilda aparece logo abaixo do nome do jogador.
2. Procure visualmente essa informação em cada linha.
3. Associe a guilda ao jogador correspondente.
4. A guilda pode aparecer em posições diferentes dependendo do tamanho e da organização do print.
5. Não confunda guilda com equipe, clã de outra linha ou informação de outro jogador.
6. Se não conseguir identificar a guilda com segurança, use null.
7. A guilda deve ficar em um campo separado chamado guild_name.
8. Nunca acrescente a guilda ao player_name.

EXEMPLO:

Jogador: GUlZIN7L
Guilda: GRITOS DA GUERRA

Resultado correto:

{
  "player_name": "GUlZIN7L",
  "guild_name": "GRITOS DA GUERRA"
}

Resultado incorreto:

{
  "player_name": "GUlZIN7L GRITOS DA GUERRA"
}

ESTATÍSTICAS:

- Kills deve ser um número inteiro.
- Mortes deve ser um número inteiro ou null.
- Assistências deve ser um número inteiro ou null.
- Dano deve ser um número inteiro ou null.
- Se uma estatística não estiver visível, use null.
- Não invente valores.
- Extraia todos os jogadores visíveis.
- Cada jogador deve aparecer apenas uma vez dentro da mesma imagem.

IMPORTANTE SOBRE NOMES PARECIDOS:

Dois jogadores podem aparecer com nomes visualmente diferentes por causa de:
- Nome animado ou em movimento.
- Texto cortado.
- Diferenças de resolução.
- Símbolos especiais.
- Letras parcialmente escondidas.

Não considere automaticamente que são pessoas diferentes.
Entretanto, não una jogadores apenas porque possuem guildas iguais.
Deixe a comparação definitiva para a etapa de identificação do sistema.

REGRAS FINAIS:

- player_name contém somente o nome do jogador.
- guild_name contém somente a guilda identificada.
- team_name deve ser sempre null.
- Nunca use a guilda como nome de jogador.
- Nunca use o nome de equipe como guilda sem evidência visual.
- Não invente informações.

Responda SOMENTE com JSON válido neste formato:

{
  "players": [
    {
      "player_name": "NOME DO JOGADOR",
      "guild_name": "NOME DA GUILDA",
      "kills": 0,
      "deaths": null,
      "assists": null,
      "damage": null,
      "matches": null,
      "wins": null,
      "headshots": null,
      "team_name": null
    }
  ]
}

Se a guilda não estiver visível, use null.

Se não identificar jogadores, retorne:

{
  "players": []
}
`;

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 90000);

    let response;

    try {
      response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },

          signal: controller.signal,

          body: JSON.stringify({
            model: "gemini-3.5-flash-lite",

            store: false,

            generation_config: {
              thinking_level: "minimal",
              max_output_tokens: 4096
            },

            input: [
              {
                type: "text",
                text: prompt
              },
              {
                type: "image",
                data: base64,
                mime_type: mimeType
              }
            ]
          })
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      console.error("Resposta inválida:", responseText);

      return res.status(502).json({
        error: "O Google retornou uma resposta inválida."
      });
    }

    if (!response.ok) {
      console.error("Erro Gemini:", result);

      return res.status(502).json({
        error:
          "Erro do Gemini: " +
          (
            result?.error?.message ||
            result?.message ||
            "Erro desconhecido."
          )
      });
    }

    const output = (result.steps || [])
      .filter(step => step.type === "model_output")
      .flatMap(step => step.content || [])
      .filter(item => item.type === "text")
      .map(item => item.text)
      .join("\n");

    if (!output) {
      console.error("Resposta sem texto:", result);

      return res.status(502).json({
        error: "O Gemini não retornou dados de texto."
      });
    }

    const cleanOutput = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    let data;

    try {
      data = JSON.parse(cleanOutput);
    } catch {
      console.error("JSON inválido:", output);

      return res.status(502).json({
        error: "O Gemini respondeu em formato inválido."
      });
    }

    if (!Array.isArray(data.players)) {
      return res.status(502).json({
        error: "Lista de jogadores inválida."
      });
    }

    const players = data.players
      .filter(player => {
        return (
          player &&
          typeof player.player_name === "string" &&
          player.player_name.trim().length > 0
        );
      })
      .map(player => ({
        ...player,
        player_name: player.player_name.trim(),

        guild_name:
          typeof player.guild_name === "string" &&
          player.guild_name.trim().length > 0
            ? player.guild_name.trim()
            : null,

        team_name: null
      }));

    console.log(
      "Análise concluída em:",
      ((Date.now() - startTime) / 1000).toFixed(2),
      "segundos"
    );

    return res.status(200).json({
      players
    });

  } catch (error) {
    console.error("Erro na análise:", error);

    if (error.name === "AbortError") {
      return res.status(504).json({
        error: "A análise demorou demais. Tente novamente."
      });
    }

    return res.status(500).json({
      error: "Erro interno: " + error.message
    });
  }
};
