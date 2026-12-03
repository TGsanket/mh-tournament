document.addEventListener("DOMContentLoaded", () => {
    loadTournaments();
    loadWinners();
});

async function loadTournaments() {
    const list = document.getElementById("tournament-list");
    list.textContent = "Loading tournaments...";

    const { data, error } = await window.db
        .from("tournaments")
        .select("id, title, game_mode, map, max_slots, start_time, reward_description")
        .eq("status", "published")
        .order("start_time", { ascending: true });

    if (error) {
        console.error("Tournament loading error:", error);
        list.textContent = "Unable to load tournaments.";
        return;
    }

    list.replaceChildren();

    if (!data || data.length === 0) {
        list.textContent = "No tournaments available yet.";
        return;
    }

    // Live slot counts
    const filledMap = {};
    const { data: counts, error: cErr } = await window.db.rpc("get_slot_counts");
    if (cErr) console.error("Slot count error:", cErr);
    (counts || []).forEach(c => filledMap[c.tournament_id] = c.filled);

    const names = {
        lone_wolf_single: "Lone Wolf 1v1",
        lone_wolf_duo: "Lone Wolf 2v2",
        cs_4v4: "Clash Squad 4v4",
        br_solo: "BR Solo",
        br_duo: "BR Duo",
        br_squad: "BR Squad"
    };

    data.forEach(tournament => {
        const filled = filledMap[tournament.id] || 0;
        const isFull = filled >= tournament.max_slots;

        const card = document.createElement("div");
        card.className = "tournament-card";

        const title = document.createElement("h3");
        title.textContent = tournament.title || "Free Fire Tournament";

        const mode = document.createElement("p");
        mode.textContent = "Mode: " +
            (names[tournament.game_mode] || tournament.game_mode);

        const map = document.createElement("p");
        map.textContent = "Map: " + (tournament.map || "Not specified");

        const slots = document.createElement("p");
        slots.textContent = "Slots: " + filled + "/" + tournament.max_slots;

        const date = document.createElement("p");
        date.textContent = "Date: " +
            (tournament.start_time
                ? new Date(tournament.start_time).toLocaleString()
                : "To be announced");

        const reward = document.createElement("p");
        reward.textContent = "Reward: " +
            (tournament.reward_description || "To be announced");

        const joinButton = document.createElement("button");
        joinButton.type = "button";
        joinButton.className = "btn join-btn";

        if (isFull) {
            joinButton.textContent = "Full";
            joinButton.disabled = true;
        } else {
            joinButton.textContent = "Join Tournament";
            joinButton.addEventListener("click", () => {
                window.location.href =
                    "register.html?tournament_id=" +
                    encodeURIComponent(tournament.id);
            });
        }

        card.append(title, mode, map, slots, date, reward, joinButton);
        list.appendChild(card);
    });
}


async function loadWinners() {
    const box = document.getElementById("winner-list");

    const { data, error } = await window.db
        .from("winner_results")
        .select("tournament_id, tournament_title, position, gaming_name, team_name, kills, reward_text, declared_at")
        .order("declared_at", { ascending: false })
        .order("position", { ascending: true });

    if (error) {
        console.error("Winners loading error:", error);
        box.textContent = "Unable to load winners.";
        return;
    }
    if (!data || data.length === 0) {
        box.textContent = "Winners will appear here.";
        return;
    }

    box.replaceChildren();
    const medals = { 1: "🥇", 2: "🥈", 3: "🥉" };
    const groups = new Map();
    data.forEach(w => {
        if (!groups.has(w.tournament_id)) groups.set(w.tournament_id, []);
        groups.get(w.tournament_id).push(w);
    });

    groups.forEach(rows => {
        const card = document.createElement("div");
        card.className = "tournament-card";

        const h = document.createElement("h3");
        h.textContent = rows[0].tournament_title;
        card.append(h);

        rows.forEach(w => {
            const p = document.createElement("p");
            let text = (medals[w.position] || "") + " " +
                (w.team_name ? w.team_name + " (" + w.gaming_name + ")" : w.gaming_name) +
                " | Kills: " + (w.kills || 0);
            if (w.reward_text) text += " | " + w.reward_text;
            p.textContent = text;
            card.append(p);
        });

        box.append(card);
    });
}
