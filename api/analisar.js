
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Use POST."
    });
  }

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

    const base64 = image.replace(/^data:image\/\w+;base64,/, "");

    if (base64.length > 3500000) {
      return res.status(413).json({
        error: "Imagem muito grande. Envie uma imagem menor."
      });
    }

    const prompt = `
Analise esta imagem de uma tabela de resultados de Free Fire.

Identifique TODOS os jogadores visíveis e extraia seus dados.

Retorne SOMENTE JSON válido neste formato:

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
- Não invente informações.
- Use null quando um dado não estiver visível.
- Preserve exatamente os nomes dos jogadores.
- Kills deve ser um número inteiro.
- Não confunda posição com quantidade de kills.
- Não repita jogadores.
- Não invente nomes ilegíveis.
- Se não identificar jogadores, retorne players vazio.
`;

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          model: "gemini-3.8-flash",

          generation_config: {
            thinking_level: "low"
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

    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      console.error("Resposta inválida do Gemini:", responseText);

      return res.status(502).json({
        error: "O Google retornou uma resposta inválida."
      });
    }

    if (!response.ok) {
      console.error("Erro Gemini:", result);

      const googleError =
        result?.error?.message ||
        result?.message ||
        "Erro desconhecido na API do Gemini.";

      return res.status(502).json({
        error: "Erro do Gemini: " + googleError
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
      console.error("JSON gerado pelo Gemini:", output);

      return res.status(502).json({
        error: "O Gemini respondeu em formato inválido."
      });
    }

    if (!Array.isArray(data.players)) {
      return res.status(502).json({
        error: "A resposta não contém uma lista válida de jogadores."
      });
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error("Erro na análise:", error);

    return res.status(500).json({
      error: "Erro interno: " + error.message
    });
  }
};
