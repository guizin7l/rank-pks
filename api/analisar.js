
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
Analise esta imagem de uma tabela de resultados de Free Fire.

Extraia TODOS os jogadores que conseguir identificar.

Não invente informações.
Se um dado não estiver visível, use null.

Responda SOMENTE com JSON válido neste formato:

{
  "players": [
    {
      "player_name": "nome",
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

REGRAS:
- Cada jogador deve aparecer apenas uma vez.
- Kills deve ser um número inteiro.
- Não confunda posição com quantidade de kills.
- Preserve exatamente os nomes visíveis.
- Não invente nomes ilegíveis.
- Use null para informações não visíveis.
- Não ignore jogadores visíveis.
- Se não identificar jogadores, retorne players vazio.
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

    console.log(
      "Análise concluída em:",
      ((Date.now() - startTime) / 1000).toFixed(2),
      "segundos"
    );

    return res.status(200).json(data);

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
