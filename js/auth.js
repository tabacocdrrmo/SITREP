// Login gate + authenticated proxy helper for the SITREP app.
// Only admin/operator accounts may use SIT REP. All data calls go through the
// sitrep-data edge function, so the Apps Script URL never reaches this app.
// The overlay's layout lives in css/sitrep-login.css.

const { createClient } = supabase;
const supabaseClient = createClient(
    "https://lwlpftfaxtvhdvmxcvtm.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3bHBmdGZheHR2aGR2bXhjdnRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM0Nzk5NzksImV4cCI6MjA5OTA1NTk3OX0.gAv_Yh3n-y6KlWq1kpa5XFojrQfqRDQnutv1t8IwU1U"
);

const ALLOWED_ROLES = ["admin", "operator"];

// The tab title changes while the gate is up so this login is identifiable as
// SIT REP, not mistaken for the operations-center portal that shares its look.
const ORIGINAL_TITLE = document.title;
const LOGIN_TITLE = "Sign in · SIT REP | Tabaco CDRRMO";

const LOGIN_MESSAGES = {
    username: "Enter your username.",
    password: "Enter your password.",
    credentials: "That username and password do not match. Check both and try again.",
    unauthorized: "This account is not authorized to use SIT REP. Contact an administrator.",
    network: "Sign-in could not be completed. Check your connection and try again."
};

function usernameToEmail(username) {
    return username
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .toLowerCase() + '@placeholder.com';
}

// Calls the sitrep-data edge function (admin/operator only). Throws when the
// session is missing, expired, or the role is not allowed.
async function invokeSitrepData(action, body) {
    const { data, error } = await supabaseClient.functions.invoke("sitrep-data", {
        body: { action: action, ...(body || {}) }
    });
    if (error) {
        const status = (error.context && error.context.status) || 0;
        if (status === 401 || status === 403) {
            await supabaseClient.auth.signOut();
            throw new Error("Your session is no longer authorized. Please log in again.");
        }
        throw error;
    }
    return data;
}

async function currentRole(userId) {
    const { data, error } = await supabaseClient
        .from("accounts")
        .select("role")
        .eq("auth_user_id", userId)
        .maybeSingle();
    if (error || !data) return "";
    return data.role || "";
}

function loginOverlayHTML() {
    return `
    <div id="sitrepLoginOverlay" hidden>
        <main class="sl-shell">
            <aside class="sl-brand" aria-label="Tabaco City Disaster Risk Reduction and Management Office">
                <img class="sl-brand-bg" src="assets/images/BGCDRRMOCommandCenter.png"
                     width="1240" height="960" alt="" aria-hidden="true" fetchpriority="high">
                <div class="sl-brand-in">
                    <div class="sl-brand-top">
                        <img class="sl-seal" src="CDRRMO Logo.png" width="68" height="68" alt="CDRRMO seal">
                        <div>
                            <p class="sl-city">Tabaco City</p>
                            <p class="sl-org">Disaster Risk Reduction<br>&amp; Management Office</p>
                        </div>
                    </div>
                    <div class="sl-brand-copy">
                        <p class="sl-eyebrow">Situation Report Log</p>
                        <p class="sl-display">Log it.<br><em>Report it.</em></p>
                        <p class="sl-lede">Incident logs and situation reports from the field, captured as calls come in across the 47 barangays of Tabaco City.</p>
                    </div>
                    <div class="sl-brand-foot">
                        <p class="sl-status"><span class="sl-dot" aria-hidden="true"></span>SIT REP &middot; Incident Log</p>
                    </div>
                </div>
            </aside>

            <section class="sl-panel" aria-labelledby="sitrepSigninH">
                <div class="sl-panel-in">
                    <p class="sl-app-badge"><i class="fa-solid fa-file-lines" aria-hidden="true"></i>SIT REP <span>Incident Log</span></p>
                    <p class="sl-eyebrow">Personnel access</p>
                    <h1 id="sitrepSigninH">Sign in</h1>
                    <p class="sl-sub">Use the SIT REP username and password issued by your administrator.</p>

                    <form id="sitrepLoginForm" novalidate>
                        <div class="sl-field">
                            <label for="sitrepUsername">Username</label>
                            <div class="sl-control">
                                <i class="fa-regular fa-user" aria-hidden="true"></i>
                                <input type="text" id="sitrepUsername" autocomplete="username"
                                       autocapitalize="none" spellcheck="false"
                                       placeholder="juan.delacruz" required>
                            </div>
                        </div>

                        <div class="sl-field">
                            <label for="sitrepPassword">Password</label>
                            <div class="sl-control">
                                <i class="fa-solid fa-lock" aria-hidden="true"></i>
                                <input type="password" id="sitrepPassword" autocomplete="current-password"
                                       placeholder="Enter your password" required>
                                <button type="button" class="sl-reveal" id="sitrepReveal"
                                        aria-label="Show password" aria-pressed="false">
                                    <i class="fa-solid fa-eye" aria-hidden="true"></i>
                                </button>
                            </div>
                        </div>

                        <p class="sl-error" id="sitrepLoginError" role="alert" hidden>
                            <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                            <span id="sitrepErrorText"></span>
                        </p>

                        <button class="sl-submit" id="sitrepLoginBtn" type="submit">
                            <span class="sl-spinner" aria-hidden="true"></span>
                            <span id="sitrepSubmitLabel">Sign in</span>
                            <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </button>
                    </form>

                    <p class="sl-note">Access is restricted to CDRRMO administrators and dispatch operators. If you have lost your credentials, contact an administrator.</p>
                    <p class="sl-copyright">&copy; 2026 Tabaco City Disaster Risk Reduction and Management Office</p>
                </div>
            </section>
        </main>
    </div>`;
}

function showLoginError(message) {
    var box = document.getElementById("sitrepLoginError");
    var text = document.getElementById("sitrepErrorText");
    if (text) text.textContent = message;
    if (box) box.hidden = false;
}

function clearLoginError() {
    var box = document.getElementById("sitrepLoginError");
    var text = document.getElementById("sitrepErrorText");
    if (text) text.textContent = "";
    if (box) box.hidden = true;
}

function markInvalid(input) {
    if (!input) return;
    input.setAttribute("aria-invalid", "true");
    input.focus({ preventScroll: true });
}

function clearInvalid(input) {
    if (input) input.removeAttribute("aria-invalid");
}

function setBusy(busy) {
    var button = document.getElementById("sitrepLoginBtn");
    var label = document.getElementById("sitrepSubmitLabel");
    if (button) {
        button.disabled = busy;
        button.classList.toggle("is-loading", busy);
    }
    if (label) label.textContent = busy ? "Signing in" : "Sign in";
}

function showLogin() {
    document.body.classList.add("login-locked");
    document.title = LOGIN_TITLE;
    var overlay = document.getElementById("sitrepLoginOverlay");
    if (overlay) overlay.hidden = false;
    var username = document.getElementById("sitrepUsername");
    if (username) username.focus({ preventScroll: true });
}

function hideLogin() {
    document.body.classList.remove("login-locked");
    document.title = ORIGINAL_TITLE;
    var overlay = document.getElementById("sitrepLoginOverlay");
    if (overlay) overlay.hidden = true;
}

async function handleLoginSubmit(ev) {
    ev.preventDefault();
    var usernameInput = document.getElementById("sitrepUsername");
    var passwordInput = document.getElementById("sitrepPassword");
    var userIn = usernameInput.value.trim();
    var passIn = passwordInput.value;

    clearLoginError();
    clearInvalid(usernameInput);
    clearInvalid(passwordInput);

    if (!userIn) {
        showLoginError(LOGIN_MESSAGES.username);
        markInvalid(usernameInput);
        return;
    }
    if (!passIn) {
        showLoginError(LOGIN_MESSAGES.password);
        markInvalid(passwordInput);
        return;
    }

    setBusy(true);
    try {
        const { data: authData, error: authError } = await supabaseClient.auth.signInWithPassword({
            email: usernameToEmail(userIn),
            password: passIn
        });
        if (authError) throw new Error("credentials");

        const role = await currentRole(authData.user.id);
        if (ALLOWED_ROLES.indexOf(role) === -1) {
            await supabaseClient.auth.signOut();
            throw new Error("unauthorized");
        }
        onAuthorized();
    } catch (err) {
        var key = err && err.message;
        if (key !== "credentials" && key !== "unauthorized") {
            console.error("SITREP sign-in failed:", err);
        }
        showLoginError(LOGIN_MESSAGES[key] || LOGIN_MESSAGES.network);
        passwordInput.select();
    } finally {
        setBusy(false);
    }
}

function onAuthorized() {
    hideLogin();
    if (!document.getElementById("sitrepLogout")) {
        const b = document.createElement("button");
        b.id = "sitrepLogout";
        b.textContent = "Log out";
        b.onclick = logout;
        document.body.appendChild(b);
    }
    if (typeof window.onLoginReady === "function") {
        try { window.onLoginReady(); } catch (err) { console.error("onLoginReady error:", err); }
    }
}

async function logout() {
    await supabaseClient.auth.signOut();
    const b = document.getElementById("sitrepLogout");
    if (b) b.remove();
    document.dispatchEvent(new CustomEvent("sitrep-logout"));
    showLogin();
}

async function initLogin() {
    const wrap = document.createElement("div");
    wrap.innerHTML = loginOverlayHTML();
    document.body.appendChild(wrap.firstElementChild);

    document.getElementById("sitrepLoginForm").addEventListener("submit", handleLoginSubmit);

    var reveal = document.getElementById("sitrepReveal");
    if (reveal) {
        reveal.addEventListener("click", function () {
            var password = document.getElementById("sitrepPassword");
            var visible = password.type === "text";
            password.type = visible ? "password" : "text";
            reveal.setAttribute("aria-pressed", visible ? "false" : "true");
            reveal.setAttribute("aria-label", visible ? "Show password" : "Hide password");
            var icon = reveal.querySelector("i");
            if (icon) icon.className = visible ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
            password.focus({ preventScroll: true });
        });
    }

    ["sitrepUsername", "sitrepPassword"].forEach(function (id) {
        var input = document.getElementById(id);
        if (!input) return;
        input.addEventListener("input", function () {
            clearInvalid(input);
            var box = document.getElementById("sitrepLoginError");
            if (box && !box.hidden) clearLoginError();
        });
    });

    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) {
        const role = await currentRole(session.user.id);
        if (ALLOWED_ROLES.indexOf(role) !== -1) {
            onAuthorized();
            return;
        }
        await supabaseClient.auth.signOut();
    }
    showLogin();
}

document.addEventListener("DOMContentLoaded", initLogin);
