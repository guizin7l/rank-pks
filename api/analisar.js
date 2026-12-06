
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Use POST." });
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

Extraia TODOS os jogadores que conseguir identificar.
Não invente informações. Se um dado não estiver visível,
use null.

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

Regras:
- Cada jogador deve aparecer apenas uma vez.
- Kills deve ser um número inteiro.
- Não confunda posição no ranking com quantidade de kills.
- Preserve exatamente os nomes visíveis.
- Se não conseguir ler um nome, não invente.
- Se não houver jogadores identificáveis, retorne players vazio.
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
          input: [
            { type: "text", text: prompt },
            {
              type: "image",
              data: base64,
              mime_type: mimeType
            }
          ]
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Erro Gemini:", result);
      return res.status(502).json({
        error: "O Gemini não conseguiu analisar a imagem."
      });
    }

    const output = (result.steps || [])
      .filter(step => step.type === "model_output")
      .flatMap(step => step.content || [])
      .filter(item => item.type === "text")
      .map(item => item.text)
      .join("\n");

    if (!output) {
      return res.status(502).json({
        error: "O Gemini não retornou dados de texto."
      });
    }

    const cleanOutput = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const data = JSON.parse(cleanOutput);

    if (!Array.isArray(data.players)) {
      throw new Error("Formato de resposta inválido.");
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error("Erro na análise:", error);

    return res.status(500).json({
      error: "Não foi possível analisar a imagem."
    });
  }
};
