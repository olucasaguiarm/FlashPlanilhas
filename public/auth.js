// Configurações do Supabase
const SUPABASE_URL = 'https://kffxgzhnitdvtphbbaja.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtmZnhnemhuaXRkdnRwaGJiYWphIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYyOTAyNzksImV4cCI6MjA5MTg2NjI3OX0.16t5mRUuBRyHlDAYd2WxikUfm1c82aB7Li5yHtIldZM';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

async function checkSession() {
  const { data: { session }, error } = await sb.auth.getSession();
  return session;
}

async function logout() {
  await sb.auth.signOut();
  window.location.href = 'login.html';
}

// ── LÓGICA DA TELA DE LOGIN (se estiver nela) ──
let isSignup = false;

function toggleSignup() {
  isSignup = !isSignup;
  const sf = document.getElementById('signup-fields');
  if(sf) {
    sf.style.display = isSignup ? 'block' : 'none';
    document.getElementById('btn-login').textContent = isSignup ? 'Criar Conta' : 'Entrar na Plataforma';
    document.getElementById('btn-signup').textContent = isSignup ? 'Já tem conta? Entrar' : 'Não tem conta? Criar conta';
  }
}

function togglePassword() {
  const pwInput = document.getElementById('password');
  const pwBtn = document.getElementById('toggle-pw-btn');
  if (pwInput.type === 'password') {
    pwInput.type = 'text';
    pwBtn.textContent = '🙈';
  } else {
    pwInput.type = 'password';
    pwBtn.textContent = '👁️';
  }
}

async function handleLogin() {
  const email = document.getElementById('email')?.value;
  const password = document.getElementById('password')?.value;
  const username = document.getElementById('username')?.value;
  const display_name = document.getElementById('display-name')?.value;
  const errDiv = document.getElementById('auth-error');
  if(errDiv) errDiv.textContent = '';
  
  if(!email || !password) {
    if(errDiv) errDiv.textContent = 'Preencha email e senha.';
    return;
  }
  
  const btn = document.getElementById('btn-login');
  if(btn) btn.disabled = true;

  try {
    if (isSignup) {
      if (!username || !display_name) throw new Error("Preencha o username e seu nome.");
      const { data, error } = await sb.auth.signUp({
        email, 
        password,
        options: { 
          data: { username: username.toLowerCase().trim(), display_name } 
        }
      });
      if (error) throw error;
      alert("Conta criada com sucesso! Você já pode entrar.");
      toggleSignup();
    } else {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        if(error.message.includes("Invalid login")) throw new Error("Email ou senha incorretos.");
        throw error;
      }
      window.location.href = 'app.html';
    }
  } catch (err) {
    if(errDiv) errDiv.textContent = err.message;
  } finally {
    if(btn) btn.disabled = false;
  }
}
