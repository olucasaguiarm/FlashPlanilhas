require('dotenv').config();
const express = require('express');
const multer = require('multer');

const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Multer - upload em memória
const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

// OpenRouter AI (gratuito)
// Sem SDK necessário, usaremos fetch nativo

// Banco Legado (bets.json) migrado para Supabase.
// ─── PROMPT PARA O GROQ (LLaMA Vision) ──────────────────────────────────
const ANALYSIS_PROMPT = `Você é um especialista em análise de prints de apostas esportivas. Analise esta imagem e extraia TODOS os dados visíveis.

Retorne APENAS um JSON válido (sem markdown, sem explicações, sem texto antes ou depois) com a seguinte estrutura:

Para aposta SIMPLES:
{"tipo":"simples","casa":"Betano","esporte":"Futebol","liga":"nome da liga","partida":"Time A vs Time B","time_casa":"Time A","time_visitante":"Time B","mercado":"Total de Gols","selecao":"Mais de 2.5","odd":1.98,"stake":75.00,"retorno_potencial":148.50,"data_evento":"04/04/2026","hora_evento":"21:00","status":"andamento","lucro_prejuizo":null}

Para aposta MÚLTIPLA:
{"tipo":"multipla","casa":"Betano","selecoes":[{"esporte":"Futebol","liga":"Serie A","partida":"Time A vs Time B","time_casa":"Time A","time_visitante":"Time B","mercado":"Resultado FT","selecao":"Time A","odd":2.10,"status":"andamento"}],"odd_total":3.45,"stake":30.00,"retorno_potencial":103.50,"data_evento":"04/04/2026","hora_evento":"21:00","status":"andamento","lucro_prejuizo":null}

REGRAS OBRIGATÓRIAS:
- Retorne SOMENTE o JSON, nada mais
- status pode ser: "green" (ganhou), "red" (perdeu), "reembolso" (void), "meio_green" (ganhou parcial), "meio_red" (perdeu parcial), "andamento" (em aberto)
- Se a aposta já tem resultado visível na imagem, use o status correto
- Se ainda está em andamento, use "andamento" e lucro_prejuizo: null
- Se ganhou: lucro_prejuizo = retorno_potencial - stake
- Se perdeu: lucro_prejuizo = -(stake)
- Identifique a casa pelo visual: Betano (azul/verde), Bet365 (verde escuro), Superbet (roxo/amarelo)
- Valores numéricos sempre com ponto decimal (ex: 75.00, não 75,00)
- Se um campo não está visível, use null`;

// ─── ROTA: ANALISAR PRINT ────────────────────────────────────────────────
app.post('/api/analyze', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Nenhuma imagem enviada' });
    if (!process.env.OPENROUTER_API_KEY) {
      return res.status(400).json({ error: 'API Key do OpenRouter não configurada. Configure OPENROUTER_API_KEY no arquivo .env' });
    }

    const base64Image = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype;

    const apiResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "Planilha Neuro",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        "model": "nvidia/nemotron-nano-12b-v2-vl:free",
        "messages": [
          {
            "role": "user",
            "content": [
              { "type": "text", "text": ANALYSIS_PROMPT },
              { "type": "image_url", "image_url": { "url": `data:${mimeType};base64,${base64Image}` } }
            ]
          }
        ],
        "temperature": 0.1,
        "max_tokens": 1024
      })
    });

    const completion = await apiResponse.json();
    if (completion.error) {
      console.error('OPENROUTER RAW ERROR:', JSON.stringify(completion.error, null, 2));
      throw new Error(completion.error.message || JSON.stringify(completion.error));
    }

    const responseText = completion.choices[0]?.message?.content?.trim() || '';

    // Limpar possível markdown
    const jsonText = responseText
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();

    const betData = JSON.parse(jsonText);
    res.json({ success: true, data: betData });

  } catch (error) {
    console.error('Erro ao analisar imagem:', error);
    if (error instanceof SyntaxError) {
      res.status(422).json({ error: 'Não foi possível extrair os dados do print. Tente uma imagem mais clara.' });
    } else {
      res.status(500).json({ error: 'Erro ao processar imagem: ' + error.message });
    }
  }
});

// Rotas de dados removidas. O Front-end agora conecta diretamente com o Supabase.

app.listen(PORT, () => {
  console.log(`\n🚀 Planilha Neuro rodando em http://localhost:${PORT}\n`);
});
