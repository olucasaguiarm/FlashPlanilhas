require('dotenv').config();
const Groq = require('groq-sdk');
const fs = require('fs');
const path = require('path');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const ANALYSIS_PROMPT = `Você é um especialista em análise de prints de apostas esportivas. Analise esta imagem e extraia TODOS os dados visíveis.

Retorne APENAS um JSON válido (sem markdown, sem explicações) com a seguinte estrutura:
{
  "tipo": "simples",
  "casa": "Betano",
  "esporte": "Futebol",
  "liga": "nome da liga",
  "partida": "Time A vs Time B",
  "time_casa": "Time A",
  "time_visitante": "Time B",
  "mercado": "descricao do mercado",
  "selecao": "selecao feita",
  "odd": 1.98,
  "stake": 75.00,
  "retorno_potencial": 148.50,
  "data_evento": "DD/MM/AAAA",
  "hora_evento": "HH:MM",
  "status": "green",
  "lucro_prejuizo": 73.50
}`;

async function testImage(imagePath) {
  console.log('Testando:', imagePath);
  const imageData = fs.readFileSync(imagePath);
  const base64Image = imageData.toString('base64');
  const ext = path.extname(imagePath).toLowerCase();
  const mimeMap = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
  const mimeType = mimeMap[ext] || 'image/png';
  
  const completion = await groq.chat.completions.create({
    model: 'llama-3.2-90b-vision-preview',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: ANALYSIS_PROMPT },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Image}` } }
        ]
      }
    ],
    temperature: 0.1,
    max_tokens: 1024,
  });

  const text = completion.choices[0]?.message?.content?.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  console.log('RESULTADO:');
  console.log(text);
}

testImage(process.argv[2] || 'test.png').catch(console.error);
