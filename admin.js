const MODE_NAMES = {
    lone_wolf_single: "Lone Wolf 1v1",
    lone_wolf_duo: "Lone Wolf 2v2",
    cs_4v4: "Clash Squad 4v4",
    br_solo: "BR Solo",
    br_duo: "BR Duo",
    br_squad: "BR Squad"
};

const IMG_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_IMG_BYTES = 5 * 1024 * 1024;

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
    if (show) { loadRegistrations(); refreshTournamentLists(); loadAnnouncements(); }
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

// ---------- CREATE / EDIT TOURNAMENT ----------
let editingId = null;
let editingQrPath = null;
const tForm = document.getElementById("tournament-form");
const tMessage = document.getElementById("message");

function toLocalInput(iso) {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function resetTournamentForm() {
    editingId = null;
    editingQrPath = null;
    document.getElementById("qr-current").textContent = "";
    tForm.reset();
    document.getElementById("form-heading").textContent = "Create New Tournament";
    document.getElementById("tournament-submit").textContent = "Create Tournament";
    document.getElementById("cancel-edit").hidden = true;
}

document.getElementById("cancel-edit").addEventListener("click", () => {
    resetTournamentForm();
    tMessage.textContent = "Edit cancelled.";
});

tForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const { data: { user } } = await window.db.auth.getUser();
    if (!user || !(await isAdmin(user.id))) {
        tMessage.textContent = "Admin access required.";
        return;
    }

    const clean = id => document.getElementById(id).value.trim() || null;

    const tournament = {
        title: document.getElementById("title").value.trim(),
        game_mode: document.getElementById("game_mode").value,
        map: document.getElementById("map").value.trim(),
        max_slots: Number(document.getElementById("max_slots").value),
        start_time: new Date(document.getElementById("start_time").value).toISOString(),
        reward_description: clean("reward_description"),
        prize_1st: clean("prize_1st"),
        prize_2nd: clean("prize_2nd"),
        prize_3rd: clean("prize_3rd"),
        per_kill_reward: clean("per_kill_reward"),
        entry_fee: Math.max(0, parseInt(document.getElementById("entry_fee").value, 10) || 0),
        upi_id: clean("upi_id"),
        status: document.getElementById("t_status").value
    };

    // Paid tournament checks
    const qrFile = document.getElementById("qr_file").files[0] || null;
    if (qrFile && !IMG_TYPES[qrFile.type]) {
        tMessage.textContent = "QR must be a JPG, PNG or WEBP image.";
        return;
    }
    if (qrFile && qrFile.size > MAX_IMG_BYTES) {
        tMessage.textContent = "QR image must be under 5 MB.";
        return;
    }
    if (tournament.entry_fee > 0 && !qrFile && !editingQrPath) {
        tMessage.textContent = "A paid tournament needs a payment QR image. Choose a file.";
        return;
    }

    const wasEditing = !!editingId;
    let savedId = editingId;
    let error;
    if (editingId) {
        tMessage.textContent = "Updating tournament...";
        ({ error } = await window.db.from("tournaments").update(tournament).eq("id", editingId));
    } else {
        tMessage.textContent = "Creating tournament...";
        let created;
        ({ data: created, error } = await window.db.from("tournaments").insert([tournament]).select("id").single());
        savedId = created && created.id;
    }

    if (error) {
        tMessage.textContent = "Error: " + error.message + " (Run the Step 23 SQL first.)";
        console.error(error);
        return;
    }

    // Upload the QR image (if a new one was chosen)
    if (qrFile && savedId) {
        tMessage.textContent = "Uploading QR...";
        const path = savedId + "/qr-" + Date.now() + "." + IMG_TYPES[qrFile.type];
        const up = await window.db.storage.from("payment-qr")
            .upload(path, qrFile, { contentType: qrFile.type });
        if (up.error) {
            console.error(up.error);
            tMessage.textContent = "Tournament saved, but QR upload failed: " + up.error.message +
                ". Click Edit on the tournament and try the QR again.";
            refreshTournamentLists();
            return;
        }
        const pu = await window.db.from("tournaments")
            .update({ payment_qr_path: path }).eq("id", savedId);
        if (pu.error) {
            tMessage.textContent = "QR uploaded, but saving it failed: " + pu.error.message;
            refreshTournamentLists();
            return;
        }
        if (editingQrPath) {
            await window.db.storage.from("payment-qr").remove([editingQrPath]);  // best effort
        }
    }

    tMessage.textContent = wasEditing ? "Tournament updated!" : "Tournament created successfully!";
    resetTournamentForm();
    refreshTournamentLists();
});

function refreshTournamentLists() {
    loadManageTournaments();
    loadRoomTournaments();
    loadWinnerTournaments();
}

// ---------- MANAGE TOURNAMENTS (edit / delete) ----------
async function loadManageTournaments() {
    const list = document.getElementById("manage-list");
    const msg = document.getElementById("manage-message");
    list.replaceChildren();
    msg.textContent = "Loading...";

    const { data, error } = await window.db
        .from("tournaments")
        .select("*")
        .order("start_time", { ascending: false });

    if (error) { msg.textContent = "Error: " + error.message; return; }
    if (!data.length) { msg.textContent = "No tournaments yet."; return; }
    msg.textContent = data.length + " tournament(s)";

    data.forEach(t => {
        const card = document.createElement("div");
        card.className = "tournament-card reg-card";

        const h = document.createElement("h3");
        h.textContent = t.title;
        const badge = document.createElement("span");
        badge.className = "badge badge-" + t.status;
        badge.textContent = t.status;
        h.append(" ", badge);

        card.append(
            h,
            line("Mode", MODE_NAMES[t.game_mode] || t.game_mode),
            line("Map", t.map),
            line("Start", new Date(t.start_time).toLocaleString()),
            line("Slots", String(t.max_slots)),
            line("Entry", t.entry_fee > 0 ? "₹" + t.entry_fee + (t.payment_qr_path ? " (QR uploaded)" : " (QR missing!)") : "Free")
        );

        const actions = document.createElement("div");
        actions.className = "reg-actions";

        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn";
        edit.textContent = "Edit";
        edit.addEventListener("click", () => startEdit(t));

        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn reject-btn";
        del.textContent = "Delete";
        del.addEventListener("click", () => deleteTournament(t));

        actions.append(edit, del);
        card.append(actions);
        list.append(card);
    });
}

function startEdit(t) {
    editingId = t.id;
    document.getElementById("title").value = t.title || "";
    document.getElementById("game_mode").value = t.game_mode || "";
    document.getElementById("map").value = t.map || "";
    document.getElementById("max_slots").value = t.max_slots;
    document.getElementById("start_time").value = toLocalInput(t.start_time);
    document.getElementById("reward_description").value = t.reward_description || "";
    document.getElementById("prize_1st").value = t.prize_1st || "";
    document.getElementById("prize_2nd").value = t.prize_2nd || "";
    document.getElementById("prize_3rd").value = t.prize_3rd || "";
    document.getElementById("per_kill_reward").value = t.per_kill_reward || "";
    document.getElementById("t_status").value = t.status || "published";
    document.getElementById("entry_fee").value = t.entry_fee || 0;
    document.getElementById("upi_id").value = t.upi_id || "";
    editingQrPath = t.payment_qr_path || null;
    document.getElementById("qr-current").textContent =
        editingQrPath ? "✅ A QR is already uploaded. Choose a file only to replace it." : "";

    document.getElementById("form-heading").textContent = "Edit Tournament";
    document.getElementById("tournament-submit").textContent = "Update Tournament";
    document.getElementById("cancel-edit").hidden = false;
    tMessage.textContent = "Editing: " + t.title;
    tForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deleteTournament(t) {
    const ok = confirm(
        'Delete "' + t.title + '"?\n\nAll registrations, room details and winners of this tournament will also be deleted. This cannot be undone.'
    );
    if (!ok) return;

    const msg = document.getElementById("manage-message");
    msg.textContent = "Deleting...";

    const { data, error } = await window.db
        .from("tournaments")
        .delete()
        .eq("id", t.id)
        .select();

    if (error) { msg.textContent = "Error: " + error.message; console.error(error); return; }
    if (!data || !data.length) { msg.textContent = "Delete blocked. Run the Step 18 SQL first."; return; }

    if (editingId === t.id) resetTournamentForm();
    refreshTournamentLists();
    loadRegistrations();
}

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

const GENDER_NAMES = {
    male: "Male", female: "Female", other: "Other", prefer_not_to_say: "Prefer not to say"
};

function safeInstaUrl(text) {
    if (!text) return null;
    try {
        const u = new URL(text);
        const host = u.hostname.toLowerCase();
        if (u.protocol === "https:" &&
            (host === "instagram.com" || host === "www.instagram.com") &&
            u.pathname.length > 1) return u.href;
    } catch (e) { /* invalid URL */ }
    return null;
}

async function loadRegistrations() {
    regMessage.textContent = "Loading...";
    regList.replaceChildren();

    const { data: tournaments, error: tErr } = await window.db
        .from("tournaments")
        .select("id, title, game_mode, max_slots, entry_fee");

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

    // Player profile details (DOB, gender, Instagram) for the admin to verify players
    const profMap = {};
    const userIds = [...new Set(data.map(r => r.user_id).filter(Boolean))];
    if (userIds.length) {
        const { data: profs } = await window.db
            .from("player_profiles")
            .select("*")
            .in("user_id", userIds);
        (profs || []).forEach(p => profMap[p.user_id] = p);
    }

    // Signed links for payment screenshots (valid 1 hour)
    const proofMap = {};
    const proofPaths = data.map(r => r.payment_proof_path).filter(Boolean);
    if (proofPaths.length) {
        const { data: signed } = await window.db.storage
            .from("payment-proofs")
            .createSignedUrls(proofPaths, 3600);
        (signed || []).forEach(s => { if (s.signedUrl) proofMap[s.path] = s.signedUrl; });
    }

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

        if (t.entry_fee > 0) {
            card.append(line("Entry Fee", "₹" + t.entry_fee), line("Txn ID", reg.payment_txn_id));
            const proofUrl = proofMap[reg.payment_proof_path];
            if (proofUrl) {
                const a = document.createElement("a");
                a.href = proofUrl;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                const img = document.createElement("img");
                img.src = proofUrl;
                img.alt = "Payment screenshot";
                img.className = "proof-thumb";
                img.loading = "lazy";
                a.append(img);
                const wrap = document.createElement("p");
                const b = document.createElement("strong");
                b.textContent = "Payment proof (tap to enlarge):";
                wrap.append(b, document.createElement("br"), a);
                card.append(wrap);
            } else {
                card.append(line("Payment proof", "⚠ Not found"));
            }
        }

        const pr = profMap[reg.user_id];
        if (pr) {
            card.append(
                line("DOB", pr.dob ? new Date(pr.dob + "T00:00:00").toLocaleDateString() : ""),
                line("Gender", GENDER_NAMES[pr.gender])
            );
            const ig = document.createElement("p");
            const b = document.createElement("strong");
            b.textContent = "Instagram: ";
            ig.append(b, document.createTextNode(pr.instagram_name || "-"));
            const igUrl = safeInstaUrl(pr.instagram_link);
            if (igUrl) {
                const a = document.createElement("a");
                a.href = igUrl;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                a.textContent = " Open ↗";
                ig.append(a);
            }
            card.append(ig);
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


// ---------- ANNOUNCEMENTS ----------
const annForm = document.getElementById("ann-form");
const annMsg = document.getElementById("ann-message");
const annList = document.getElementById("ann-list");

annForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = document.getElementById("ann-title").value.trim();
    const message = document.getElementById("ann-text").value.trim();
    if (!title || !message) { annMsg.textContent = "Title and message are required."; return; }

    annMsg.textContent = "Posting...";
    const { error } = await window.db.from("announcements").insert([{ title, message }]);
    if (error) {
        console.error(error);
        annMsg.textContent = "Error: " + error.message + " (Run the Step 22 SQL first.)";
        return;
    }
    annForm.reset();
    annMsg.textContent = "Announcement posted! It is now visible on the home page.";
    loadAnnouncements();
});

async function loadAnnouncements() {
    annList.replaceChildren();
    const { data, error } = await window.db
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) { annMsg.textContent = "Error: " + error.message; return; }
    if (!data.length) { annList.textContent = "No announcements yet."; return; }

    data.forEach(a => {
        const card = document.createElement("div");
        card.className = "tournament-card reg-card";

        const h = document.createElement("h3");
        h.textContent = a.title;
        const badge = document.createElement("span");
        badge.className = "badge " + (a.is_active ? "badge-published" : "badge-draft");
        badge.textContent = a.is_active ? "visible" : "hidden";
        h.append(" ", badge);

        const msg = document.createElement("p");
        msg.className = "announce-text";
        msg.textContent = a.message;

        const actions = document.createElement("div");
        actions.className = "reg-actions";

        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "btn";
        toggle.textContent = a.is_active ? "Hide" : "Show";
        toggle.addEventListener("click", () => setAnnouncementActive(a.id, !a.is_active));

        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn reject-btn";
        del.textContent = "Delete";
        del.addEventListener("click", () => deleteAnnouncement(a));

        actions.append(toggle, del);
        card.append(h, msg, line("Posted", new Date(a.created_at).toLocaleString()), actions);
        annList.append(card);
    });
}

async function setAnnouncementActive(id, active) {
    const { data, error } = await window.db
        .from("announcements").update({ is_active: active }).eq("id", id).select();
    if (error || !data || !data.length) {
        annMsg.textContent = "Update failed. " + (error ? error.message : "Check admin policy.");
        return;
    }
    loadAnnouncements();
}

async function deleteAnnouncement(a) {
    if (!confirm('Delete announcement "' + a.title + '"?')) return;
    const { data, error } = await window.db
        .from("announcements").delete().eq("id", a.id).select();
    if (error || !data || !data.length) {
        annMsg.textContent = "Delete failed. " + (error ? error.message : "Check admin policy.");
        return;
    }
    loadAnnouncements();
}
