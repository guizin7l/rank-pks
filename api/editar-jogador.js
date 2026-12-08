
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Use POST."
    });
  }

  try {
    const allowedOrigins = [
      "https://rank-pks.vercel.app"
    ];

    const origin = req.headers.origin;

    if (!origin || !allowedOrigins.includes(origin)) {
      return res.status(403).json({
        error: "Origem não autorizada."
      });
    }

    const supabaseUrl =
      "https://wilzlfmtdfcpzaaokhds.supabase.co";

    const secretKey = process.env.SUPABASE_SECRET_KEY;

    if (!secretKey) {
      return res.status(500).json({
        error: "Chave do Supabase não configurada."
      });
    }

    const { id, kills, matches } = req.body || {};

    const playerId = Number(id);
    const playerKills = Number(kills);
    const playerMatches = Number(matches);

    if (
      !Number.isSafeInteger(playerId) ||
      playerId <= 0
    ) {
      return res.status(400).json({
        error: "ID do jogador inválido."
      });
    }

    if (
      !Number.isInteger(playerKills) ||
      playerKills < 0 ||
      playerKills > 100000000
    ) {
      return res.status(400).json({
        error: "Quantidade de kills inválida."
      });
    }

    if (
      !Number.isInteger(playerMatches) ||
      playerMatches < 0 ||
      playerMatches > 100000000
    ) {
      return res.status(400).json({
        error: "Quantidade de salas inválida."
      });
    }

    const response = await fetch(
      supabaseUrl + "/rest/v1/rpc/editar_jogador_ranking",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": secretKey,
          "Authorization": "Bearer " + secretKey
        },
        body: JSON.stringify({
          p_id: playerId,
          p_kills: playerKills,
          p_matches: playerMatches
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Erro Supabase:", result);

      return res.status(502).json({
        error: "Não foi possível editar o jogador."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Jogador atualizado com sucesso!"
    });

  } catch (error) {
    console.error("Erro ao editar:", error);

    return res.status(500).json({
      error: "Erro interno ao editar jogador."
    });
  }
};
