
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

    const { id } = req.body || {};
    const playerId = Number(id);

    if (
      !Number.isSafeInteger(playerId) ||
      playerId <= 0
    ) {
      return res.status(400).json({
        error: "ID do jogador inválido."
      });
    }

    const response = await fetch(
      supabaseUrl + "/rest/v1/rpc/excluir_jogador_ranking",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": secretKey,
          "Authorization": "Bearer " + secretKey
        },
        body: JSON.stringify({
          p_id: playerId
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Erro Supabase:", result);

      return res.status(502).json({
        error: "Não foi possível excluir o jogador."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Jogador excluído com sucesso!"
    });

  } catch (error) {
    console.error("Erro ao excluir:", error);

    return res.status(500).json({
      error: "Erro interno ao excluir jogador."
    });
  }
};
