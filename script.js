document.addEventListener("DOMContentLoaded", () => {
    setupTabs();
    loadTournaments();
    loadWinners();
    loadAnnouncements();
    setInterval(updateCountdowns, 1000);
});

const MODE_NAMES = {
    lone_wolf_single: "Lone Wolf 1v1",
    lone_wolf_duo: "Lone Wolf 2v2",
    cs_4v4: "Clash Squad 4v4",
    br_solo: "BR Solo",
    br_duo: "BR Duo",
    br_squad: "BR Squad"
};

let allTournaments = [];
let filledMap = {};
let currentFilter = "all";

function setupTabs() {
    document.querySelectorAll("#filter-tabs .tab").forEach(btn => {
        btn.addEventListener("click", () => {
            currentFilter = btn.dataset.filter;
            document.querySelectorAll("#filter-tabs .tab")
                .forEach(b => b.classList.toggle("active", b === btn));
            renderTournaments();
        });
    });
}

async function loadTournaments() {
    const list = document.getElementById("tournament-list");
    list.textContent = "Loading tournaments...";

    const { data, error } = await window.db
        .from("tournaments")
        .select("id, title, game_mode, map, max_slots, start_time, entry_fee, reward_description, prize_1st, prize_2nd, prize_3rd, per_kill_reward")
        .eq("status", "published")
        .order("start_time", { ascending: true });

    if (error) {
        console.error("Tournament loading error:", error);
        list.textContent = "Unable to load tournaments.";
        return;
    }

    allTournaments = data || [];

    const { data: counts, error: cErr } = await window.db.rpc("get_slot_counts");
    if (cErr) console.error("Slot count error:", cErr);
    filledMap = {};
    (counts || []).forEach(c => filledMap[c.tournament_id] = c.filled);

    renderTournaments();
}

function renderTournaments() {
    const list = document.getElementById("tournament-list");
    list.replaceChildren();

    const shown = allTournaments.filter(t =>
        currentFilter === "all" || t.game_mode.startsWith(currentFilter));

    if (!allTournaments.length) {
        list.textContent = "No tournaments available yet.";
        return;
    }
    if (!shown.length) {
        list.textContent = "No tournaments in this category yet.";
        return;
    }

    shown.forEach(tournament => {
        const filled = filledMap[tournament.id] || 0;
        const isFull = filled >= tournament.max_slots;

        const card = document.createElement("div");
        card.className = "tournament-card";

        const title = document.createElement("h3");
        title.textContent = tournament.title || "Free Fire Tournament";

        const mode = document.createElement("p");
        mode.textContent = "Mode: " + (MODE_NAMES[tournament.game_mode] || tournament.game_mode);

        const map = document.createElement("p");
        map.textContent = "Map: " + (tournament.map || "Not specified");

        const slots = document.createElement("p");
        slots.textContent = "Slots: " + filled + "/" + tournament.max_slots;

        const date = document.createElement("p");
        date.textContent = "Date: " +
            (tournament.start_time
                ? new Date(tournament.start_time).toLocaleString()
                : "To be announced");

        const countdown = document.createElement("p");
        countdown.className = "countdown";
        countdown.dataset.start = tournament.start_time || "";

        const fee = document.createElement("p");
        const paid = tournament.entry_fee > 0;
        fee.className = "entry-fee " + (paid ? "paid" : "free");
        fee.textContent = paid ? "💳 Entry: ₹" + tournament.entry_fee : "🆓 FREE Entry";

        card.append(title, mode, map, slots, fee, date, countdown);

        // Prize information (non-cash rewards)
        const prizes = [];
        if (tournament.prize_1st) prizes.push("🥇 " + tournament.prize_1st);
        if (tournament.prize_2nd) prizes.push("🥈 " + tournament.prize_2nd);
        if (tournament.prize_3rd) prizes.push("🥉 " + tournament.prize_3rd);
        if (tournament.per_kill_reward) prizes.push("🎯 Per kill: " + tournament.per_kill_reward);

        if (prizes.length) {
            const box = document.createElement("div");
            box.className = "prize-box";
            const head = document.createElement("strong");
            head.textContent = "Rewards";
            box.append(head);
            prizes.forEach(text => {
                const p = document.createElement("p");
                p.textContent = text;
                box.append(p);
            });
            card.append(box);
        } else if (tournament.reward_description) {
            const reward = document.createElement("p");
            reward.textContent = "Reward: " + tournament.reward_description;
            card.append(reward);
        }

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
                    "register.html?tournament_id=" + encodeURIComponent(tournament.id);
            });
        }

        const playersLink = document.createElement("a");
        playersLink.className = "btn btn-ghost";
        playersLink.href = "players.html?tournament_id=" + encodeURIComponent(tournament.id);
        playersLink.textContent = "👥 Players (" + filled + ")";

        const actions = document.createElement("div");
        actions.className = "card-actions";
        actions.append(joinButton, playersLink);

        card.append(actions);
        list.appendChild(card);
    });

    updateCountdowns();
}

function updateCountdowns() {
    document.querySelectorAll(".countdown").forEach(el => {
        if (!el.dataset.start) { el.textContent = ""; return; }
        const ms = new Date(el.dataset.start).getTime() - Date.now();
        if (ms <= 0) { el.textContent = "⏱ Match started"; return; }

        const s = Math.floor(ms / 1000);
        const d = Math.floor(s / 86400);
        const h = Math.floor((s % 86400) / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;

        let text = "⏱ Starts in ";
        if (d > 0) text += d + "d " + h + "h " + m + "m";
        else if (h > 0) text += h + "h " + m + "m " + sec + "s";
        else text += m + "m " + sec + "s";
        el.textContent = text;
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


async function loadAnnouncements() {
    const section = document.getElementById("announcements");
    const box = document.getElementById("announcement-list");
    if (!section || !box) return;

    const { data, error } = await window.db
        .from("announcements")
        .select("id, title, message, created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(5);

    if (error) { console.error("Announcement error:", error); return; }
    if (!data || !data.length) return;   // section stays hidden

    box.replaceChildren();
    data.forEach(a => {
        const card = document.createElement("div");
        card.className = "tournament-card announce-card";

        const h = document.createElement("h3");
        h.textContent = a.title;
        // "NEW" badge for announcements posted in the last 48 hours
        if (Date.now() - new Date(a.created_at).getTime() < 48 * 3600 * 1000) {
            const n = document.createElement("span");
            n.className = "badge badge-approved";
            n.textContent = "new";
            h.append(" ", n);
        }

        const msg = document.createElement("p");
        msg.className = "announce-text";
        msg.textContent = a.message;

        const when = document.createElement("p");
        when.className = "announce-date";
        when.textContent = new Date(a.created_at).toLocaleString();

        card.append(h, msg, when);
        box.append(card);
    });
    section.hidden = false;
}
