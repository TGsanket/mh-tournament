// ===== EDIT YOUR LINKS HERE =====
const SOCIAL_LINKS = {
    youtube:   "https://www.youtube.com/@mh_sanket_ff_gaming",
    instagram: "https://www.instagram.com/mh_sanket_ff",
    discord:   "https://discord.gg/3cRQbzn7"
};
// ================================

(function () {
    const NS = "http://www.w3.org/2000/svg";

    function icon(kind) {
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "22");
        svg.setAttribute("height", "22");
        svg.setAttribute("aria-hidden", "true");

        const add = (tag, attrs) => {
            const el = document.createElementNS(NS, tag);
            Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
            svg.appendChild(el);
        };

        if (kind === "youtube") {
            add("rect", { x: 2, y: 5, width: 20, height: 14, rx: 4, fill: "currentColor" });
            add("path", { d: "M10 9l5 3-5 3z", fill: "#111" });
        } else if (kind === "instagram") {
            add("rect", { x: 3, y: 3, width: 18, height: 18, rx: 5, fill: "none", stroke: "currentColor", "stroke-width": 2 });
            add("circle", { cx: 12, cy: 12, r: 4, fill: "none", stroke: "currentColor", "stroke-width": 2 });
            add("circle", { cx: 17.5, cy: 6.5, r: 1.2, fill: "currentColor" });
        } else {
            add("path", { d: "M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", fill: "currentColor" });
            add("circle", { cx: 9, cy: 11.5, r: 1.4, fill: "#111" });
            add("circle", { cx: 15, cy: 11.5, r: 1.4, fill: "#111" });
        }
        return svg;
    }

    const items = [
        { key: "youtube",   label: "YouTube" },
        { key: "instagram", label: "Instagram" },
        { key: "discord",   label: "Discord" }
    ];

    function makeLink(item, withText) {
        const a = document.createElement("a");
        a.href = SOCIAL_LINKS[item.key];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "social-link social-" + item.key;
        a.setAttribute("aria-label", item.label);
        a.title = item.label;
        a.append(icon(item.key));
        if (withText) {
            const span = document.createElement("span");
            span.textContent = item.label;
            a.append(span);
        }
        return a;
    }

    document.addEventListener("DOMContentLoaded", () => {
        // Floating corner icons on every page
        const bar = document.createElement("div");
        bar.className = "social-float";
        items.forEach(i => bar.append(makeLink(i, false)));
        document.body.append(bar);

        // Buttons with text inside the follow banner (homepage)
        const box = document.getElementById("follow-box");
        if (box) items.forEach(i => box.append(makeLink(i, true)));
    });
})();
