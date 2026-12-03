const MODE_NAMES = {
    lone_wolf_single: "Lone Wolf 1v1",
    lone_wolf_duo: "Lone Wolf 2v2",
    cs_4v4: "Clash Squad 4v4",
    br_solo: "BR Solo",
    br_duo: "BR Duo",
    br_squad: "BR Squad"
};

const loginSection = document.getElementById("login-section");
const adminArea = document.getElementById("admin-area");
const logoutBtn = document.getElementById("logout-btn");

// ---------- ADMIN CHECK ----------
async function isAdmin(userId) {
    const { data, error } = await window.db
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();
    return !error && data && data.role === "admin";
}

function showAdmin(show) {
    loginSection.hidden = show;
    adminArea.hidden = !show;
    logoutBtn.hidden = !show;
    if (show) { loadRegistrations(); loadRoomTournaments(); loadWinnerTournaments(); }
}

// Keep admin logged in after page refresh
(async function restoreSession() {
    const { data: { session } } = await window.db.auth.getSession();
    if (session && await isAdmin(session.user.id)) {
        showAdmin(true);
    }
})();

// ---------- LOGIN ----------
document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = document.getElementById("login-message");
    message.textContent = "Logging in...";

    const { data, error } = await window.db.auth.signInWithPassword({
        email: document.getElementById("admin-email").value,
        password: document.getElementById("admin-password").value
    });

    if (error) {
        message.textContent = "Login failed: " + error.message;
        return;
    }

    if (!(await isAdmin(data.user.id))) {
        await window.db.auth.signOut();
        message.textContent = "Access denied. Admin account only.";
        return;
    }

    message.textContent = "Admin login successful!";
    showAdmin(true);
});

logoutBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    await window.db.auth.signOut();
    showAdmin(false);
});

// ---------- CREATE TOURNAMENT ----------
document.getElementById("tournament-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = document.getElementById("message");

    const { data: { user } } = await window.db.auth.getUser();
    if (!user || !(await isAdmin(user.id))) {
        message.textContent = "Admin access required.";
        return;
    }

    const tournament = {
        title: document.getElementById("title").value.trim(),
        game_mode: document.getElementById("game_mode").value,
        map: document.getElementById("map").value.trim(),
        max_slots: Number(document.getElementById("max_slots").value),
        start_time: new Date(document.getElementById("start_time").value).toISOString(),
        reward_description: document.getElementById("reward_description").value.trim(),
        status: "published"
    };

    message.textContent = "Creating tournament...";
    const { error } = await window.db.from("tournaments").insert([tournament]);

    if (error) {
        message.textContent = "Error: " + error.message;
        console.error(error);
    } else {
        message.textContent = "Tournament created successfully!";
        document.getElementById("tournament-form").reset();
    }
});

// ---------- REGISTRATIONS DASHBOARD ----------
const regList = document.getElementById("reg-list");
const regMessage = document.getElementById("reg-message");
const regFilter = document.getElementById("reg-filter");

document.getElementById("reg-refresh").addEventListener("click", loadRegistrations);
regFilter.addEventListener("change", loadRegistrations);

function line(label, value) {
    const p = document.createElement("p");
    const b = document.createElement("strong");
    b.textContent = label + ": ";
    p.append(b, document.createTextNode(value || "-"));
    return p;
}

async function loadRegistrations() {
    regMessage.textContent = "Loading...";
    regList.replaceChildren();

    const { data: tournaments, error: tErr } = await window.db
        .from("tournaments")
        .select("id, title, game_mode, max_slots");

    if (tErr) {
        regMessage.textContent = "Error: " + tErr.message;
        return;
    }
    const tMap = {};
    tournaments.forEach(t => tMap[t.id] = t);

    let query = window.db
        .from("registrations")
        .select("*")
        .order("created_at", { ascending: false });

    if (regFilter.value !== "all") {
        query = query.eq("approval_status", regFilter.value);
    }

    const { data, error } = await query;

    if (error) {
        regMessage.textContent = "Error: " + error.message;
        console.error(error);
        return;
    }

    if (!data.length) {
        regMessage.textContent = "No registrations found.";
        return;
    }
    regMessage.textContent = data.length + " registration(s)";

    data.forEach(reg => {
        const t = tMap[reg.tournament_id] || {};
        const card = document.createElement("div");
        card.className = "tournament-card reg-card";

        const h = document.createElement("h3");
        h.textContent = t.title || "Unknown tournament";

        const badge = document.createElement("span");
        badge.className = "badge badge-" + reg.approval_status;
        badge.textContent = reg.approval_status;
        h.append(" ", badge);

        card.append(
            h,
            line("Mode", MODE_NAMES[t.game_mode] || t.game_mode),
            line("Team", reg.team_name),
            line("Captain / Player", reg.real_name),
            line("IGN", reg.gaming_name),
            line("UID", reg.uid)
        );

        if (Array.isArray(reg.teammates_json)) {
            reg.teammates_json.forEach((m, i) => {
                card.append(line("Player " + (i + 2),
                    `${m.real_name} | IGN: ${m.gaming_name} | UID: ${m.uid}`));
            });
        }

        card.append(line("Registered", new Date(reg.created_at).toLocaleString()));

        const actions = document.createElement("div");
        actions.className = "reg-actions";

        if (reg.approval_status !== "approved") {
            const ok = document.createElement("button");
            ok.type = "button";
            ok.className = "btn approve-btn";
            ok.textContent = "Approve";
            ok.addEventListener("click", () => setStatus(reg.id, "approved"));
            actions.append(ok);
        }
        if (reg.approval_status !== "rejected") {
            const no = document.createElement("button");
            no.type = "button";
            no.className = "btn reject-btn";
            no.textContent = "Reject";
            no.addEventListener("click", () => setStatus(reg.id, "rejected"));
            actions.append(no);
        }

        card.append(actions);
        regList.append(card);
    });
}

async function setStatus(id, status) {
    regMessage.textContent = "Updating...";
    const { data, error } = await window.db
        .from("registrations")
        .update({ approval_status: status })
        .eq("id", id)
        .select();

    if (error) {
        regMessage.textContent = "Error: " + error.message;
        console.error(error);
        return;
    }
    if (!data || data.length === 0) {
        regMessage.textContent = "Update blocked. Check admin policy.";
        return;
    }
    loadRegistrations();
}


// ---------- ROOM DETAILS ----------
async function loadRoomTournaments() {
    const select = document.getElementById("room-tournament");
    const { data, error } = await window.db
        .from("tournaments")
        .select("id, title, start_time")
        .order("start_time", { ascending: false });

    select.replaceChildren();
    if (error || !data || !data.length) {
        const o = document.createElement("option");
        o.value = "";
        o.textContent = "No tournaments";
        select.append(o);
        return;
    }
    data.forEach(t => {
        const o = document.createElement("option");
        o.value = t.id;
        o.textContent = t.title + " (" + new Date(t.start_time).toLocaleString() + ")";
        select.append(o);
    });
}

document.getElementById("room-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("room-message");
    msg.textContent = "Saving...";

    const { error } = await window.db.from("room_details").upsert({
        tournament_id: document.getElementById("room-tournament").value,
        room_id: document.getElementById("room-id").value.trim(),
        room_password: document.getElementById("room-password").value.trim(),
        updated_at: new Date().toISOString()
    });

    if (error) {
        msg.textContent = "Error: " + error.message;
        console.error(error);
        return;
    }
    msg.textContent = "Room details saved.";
    document.getElementById("room-form").reset();
});


// ---------- DECLARE WINNERS ----------
const winTournament = document.getElementById("win-tournament");
const winMsg = document.getElementById("win-message");
let winRegs = {};   // registration id -> registration

async function loadWinnerTournaments() {
    const { data, error } = await window.db
        .from("tournaments")
        .select("id, title, start_time")
        .order("start_time", { ascending: false });

    winTournament.replaceChildren();
    const first = document.createElement("option");
    first.value = "";
    first.textContent = "Select tournament";
    winTournament.append(first);

    if (error || !data) return;
    data.forEach(t => {
        const o = document.createElement("option");
        o.value = t.id;
        o.textContent = t.title + " (" + new Date(t.start_time).toLocaleDateString() + ")";
        winTournament.append(o);
    });
}

function fillPlayerSelect(select, regs, optional) {
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = optional ? "- None -" : "Select winner";
    select.append(none);
    regs.forEach(r => {
        const o = document.createElement("option");
        o.value = r.id;
        o.textContent = (r.team_name ? r.team_name + " - " : "") + r.gaming_name;
        select.append(o);
    });
}

winTournament.addEventListener("change", async () => {
    winRegs = {};
    const id = winTournament.value;
    const selects = ["win-p1", "win-p2", "win-p3"].map(i => document.getElementById(i));
    if (!id) { selects.forEach((s, i) => fillPlayerSelect(s, [], i > 0)); return; }

    winMsg.textContent = "Loading approved players...";
    const { data, error } = await window.db
        .from("registrations")
        .select("id, team_name, gaming_name")
        .eq("tournament_id", id)
        .eq("approval_status", "approved");

    if (error) { winMsg.textContent = "Error: " + error.message; return; }
    (data || []).forEach(r => winRegs[r.id] = r);
    selects.forEach((s, i) => fillPlayerSelect(s, data || [], i > 0));
    winMsg.textContent = (data || []).length + " approved player(s)/team(s).";
});

document.getElementById("winner-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tid = winTournament.value;
    if (!tid) { winMsg.textContent = "Select a tournament."; return; }

    const title = winTournament.options[winTournament.selectedIndex].textContent.replace(/ \(.*\)$/, "");
    const rows = [];
    const used = new Set();

    for (let pos = 1; pos <= 3; pos++) {
        const regId = document.getElementById("win-p" + pos).value;
        if (!regId) continue;
        if (used.has(regId)) { winMsg.textContent = "Same player selected twice."; return; }
        used.add(regId);
        const reg = winRegs[regId];
        rows.push({
            tournament_id: tid,
            tournament_title: title,
            position: pos,
            gaming_name: reg.gaming_name,
            team_name: reg.team_name || null,
            kills: Number(document.getElementById("win-k" + pos).value) || 0,
            reward_text: document.getElementById("win-r" + pos).value.trim() || null
        });
    }

    if (!rows.length || rows[0].position !== 1) {
        winMsg.textContent = "Select at least the 1st place winner.";
        return;
    }

    winMsg.textContent = "Publishing...";

    const del = await window.db.from("winner_results").delete().eq("tournament_id", tid);
    if (del.error) { winMsg.textContent = "Error: " + del.error.message; return; }

    const ins = await window.db.from("winner_results").insert(rows);
    if (ins.error) { winMsg.textContent = "Error: " + ins.error.message; return; }

    const upd = await window.db.from("tournaments").update({ status: "completed" }).eq("id", tid);
    if (upd.error) { winMsg.textContent = "Winners saved, but status update failed: " + upd.error.message; return; }

    winMsg.textContent = "Winners published on the homepage!";
});


// ---------- AUTO SLOTS FROM GAME MODE ----------
document.getElementById("game_mode").addEventListener("change", (e) => {
    const slots = document.getElementById("max_slots");
    const mode = e.target.value;
    if (mode.startsWith("br_")) slots.value = 50;
    else if (mode) slots.value = 2;
    else slots.value = "";
});
