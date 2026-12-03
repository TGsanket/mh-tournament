const SUPABASE_URL = "https://bvowiiswhybibnzqloek.supabase.co";

const SUPABASE_KEY = "sb_publishable_Y3X8IQ7NHwEWdX51ZY-K6Q_gRgu-Mqn";

window.db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);