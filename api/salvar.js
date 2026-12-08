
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

    const { players, match_id } = req.body || {};

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!match_id || !uuidRegex.test(match_id)) {
      return res.status(400).json({
        error: "ID da partida inválido."
      });
    }

    if (!Array.isArray(players) || players.length === 0) {
      return res.status(400).json({
        error: "Nenhum jogador enviado."
      });
    }

    if (players.length > 50) {
      return res.status(400).json({
        error: "Máximo de 50 jogadores por envio."
      });
    }

    const fields = [
      "deaths",
      "assists",
      "damage",
      "wins",
      "headshots"
    ];

    const rows = [];

    for (const player of players) {
      const name = String(player.player_name || "").trim();

      if (!name || name.length > 80) {
        return res.status(400).json({
          error: "Nome de jogador inválido."
        });
      }

      const kills = Number(player.kills);

      if (
        !Number.isInteger(kills) ||
        kills < 0 ||
        kills > 10000
      ) {
        return res.status(400).json({
          error: "Quantidade de kills inválida."
        });
      }

      const guildName =
        typeof player.guild_name === "string"
          ? player.guild_name.trim()
          : null;

      if (guildName && guildName.length > 80) {
        return res.status(400).json({
          error: "Nome de guilda muito grande."
        });
      }

      const teamName = player.team_name
        ? String(player.team_name).trim()
        : null;

      if (teamName && teamName.length > 80) {
        return res.status(400).json({
          error: "Nome de equipe muito grande."
        });
      }

      const row = {
        player_name: name,
        guild_name: guildName || null,
        kills,
        team_name: teamName || null
      };

      for (const field of fields) {
        const value = player[field];

        if (
          value === null ||
          value === undefined ||
          value === ""
        ) {
          row[field] = 0;
          continue;
        }

        const number = Number(value);

        if (
          !Number.isInteger(number) ||
          number < 0 ||
          number > 100000000
        ) {
          return res.status(400).json({
            error: "Valor inválido: " + field
          });
        }

        row[field] = number;
      }

      rows.push(row);
    }

    const response = await fetch(
      supabaseUrl + "/rest/v1/rpc/registrar_partida",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": secretKey,
          "Authorization": "Bearer " + secretKey
        },
        body: JSON.stringify({
          p_match_id: match_id,
          novos_jogadores: rows
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Erro Supabase:", result);

      return res.status(502).json({
        error: "Não foi possível atualizar o ranking."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Partida registrada com sucesso!",
      saved: result
    });

  } catch (error) {
    console.error("Erro ao salvar:", error);

    return res.status(500).json({
      error: "Erro interno ao atualizar o ranking."
    });
  }
};
