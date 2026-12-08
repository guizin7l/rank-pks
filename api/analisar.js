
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
Você é um sistema especializado em leitura de resultados de Free Fire.

Sua tarefa é identificar os jogadores, suas estatísticas e suas respectivas GUILDAS.

IMPORTANTE:
As imagens podem ter tamanhos, resoluções, proporções, cortes,
escalas, posições e qualidades diferentes.

NÃO dependa de coordenadas fixas, dimensões específicas ou
posições absolutas para localizar os dados.

Analise a estrutura visual da imagem e identifique cada linha,
bloco ou cartão correspondente a um jogador.

REGRAS PARA IDENTIFICAR O JOGADOR:

1. Extraia o nome exatamente como aparece na área destinada
   ao nome do jogador.
2. Não misture o nome do jogador com a guilda.
3. Não acrescente palavras que não estejam visíveis.
4. Preserve letras, números, símbolos e caracteres especiais.
5. Não invente partes de nomes cortados ou ilegíveis.
6. Se o nome estiver parcialmente visível, extraia somente
   o que for possível identificar com segurança.

REGRAS PARA IDENTIFICAR A GUILDA:

1. Procure a informação da guilda associada visualmente
   ao jogador.
2. Em algumas telas, a guilda aparece logo abaixo do nome.
3. Em outras imagens, a posição e o espaçamento podem mudar.
4. Identifique a guilda pela relação visual com o jogador,
   não por uma posição fixa na imagem.
5. Extraia a guilda separadamente no campo guild_name.
6. Nunca acrescente a guilda ao player_name.
7. Se não encontrar uma guilda legível, use null.
8. Não confunda guilda com equipe, clã, título ou informação
   de outro jogador.

REGRAS PARA NOMES ANIMADOS:

Alguns nomes podem ser longos e apresentar rolagem horizontal.
Por isso, partes do nome podem estar escondidas ou cortadas.

Nesse caso:
- Não complete o nome por adivinhação.
- Não invente caracteres.
- Extraia somente os caracteres realmente identificáveis.
- A guilda deve ser extraída independentemente do nome.

REGRAS PARA ESTATÍSTICAS:

- Kills deve ser um número inteiro.
- Mortes deve ser um número inteiro ou null.
- Assistências deve ser um número inteiro ou null.
- Dano deve ser um número inteiro ou null.
- Vitórias deve ser um número inteiro ou null.
- Headshots deve ser um número inteiro ou null.
- Se uma estatística não estiver visível, use null.

REGRAS IMPORTANTES:

- Cada jogador deve aparecer apenas uma vez na resposta.
- Não misture informações de jogadores diferentes.
- Não associe a guilda de um jogador a outro.
- Não use a guilda como nome do jogador.
- Não use o nome da equipe como nome do jogador.
- O campo team_name deve ser sempre null.
- A guilda será usada internamente pelo sistema.
- Não invente informações para preencher campos vazios.

EXEMPLO:

Jogador: GUlZIN7L
Guilda: PKS

Retorno correto:

{
  "player_name": "GUlZIN7L",
  "guild_name": "PKS"
}

Retorno incorreto:

{
  "player_name": "GUlZIN7L PKS"
}

Responda SOMENTE com JSON válido neste formato:

{
  "players": [
    {
      "player_name": "NOME EXATO DO JOGADOR",
      "guild_name": "NOME DA GUILDA OU NULL",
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
      .map(player => {
        const guild = typeof player.guild_name === "string"
          ? player.guild_name.trim()
          : "";

        return {
          ...player,
          player_name: player.player_name.trim(),
          guild_name: guild || null,
          team_name: null
        };
      });

    console.log(
      "Análise concluída em:",
      ((Date.now() - startTime) / 1000).toFixed(2),
      "segundos"
    );

    console.log(
      "Jogadores identificados:",
      players.length
    );

    console.log(
      "Guildas identificadas:",
      players.filter(player => player.guild_name).length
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
