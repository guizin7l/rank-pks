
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

Sua tarefa é identificar os JOGADORES e suas estatísticas.

REGRA PRINCIPAL:
Extraia os nomes exclusivamente da coluna que contém os nomes dos jogadores.

É PROIBIDO:
- Colocar nomes de guildas junto aos jogadores.
- Colocar nomes de equipes junto aos jogadores.
- Colocar nomes de clãs junto aos jogadores.
- Usar informações da coluna de equipe para completar nomes.
- Misturar duas colunas diferentes.
- Inventar ou completar nomes que não estejam visíveis.

IMPORTANTE:
Se a tabela tiver colunas como:
Jogador | Kills | Mortes | Assist. | Dano | Equipe

Você deve pegar o nome SOMENTE da coluna "Jogador".

A coluna "Equipe" deve ser completamente ignorada.

EXEMPLO:
Se aparecer:

Jogador: GUlZIN7L
Equipe: GRITOS DA GUERRA

O resultado correto será:
"player_name": "GUlZIN7L"

Nunca retorne:
"GUlZIN7L GRITOS DA GUERRA"

OUTRAS REGRAS:
- Preserve o nome exatamente como aparece na coluna de jogadores.
- Não acrescente palavras de outras colunas.
- Não confunda nome de guilda com nome de jogador.
- Não use o nome da equipe como nome de jogador.
- Cada jogador deve aparecer apenas uma vez.
- Extraia todos os jogadores visíveis.
- Kills deve ser um número inteiro.
- Se uma estatística não estiver visível, use null.
- Se o nome estiver ilegível, não invente.
- O campo team_name deve ser sempre null.
- Não retorne nomes de guildas ou equipes em nenhum campo.

Responda SOMENTE com JSON válido neste formato:

{
  "players": [
    {
      "player_name": "NOME EXATO DO JOGADOR",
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

    // Remove possíveis nomes de equipe retornados pela IA.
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
