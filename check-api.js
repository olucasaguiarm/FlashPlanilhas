require('dotenv').config();
const { GoogleGenerativeAI } = require('@google/generative-ai');

async function check() {
  const key = process.env.GEMINI_API_KEY;
  console.log('Chave:', key ? key.slice(0,10) + '...' : 'NÃO ENCONTRADA');
  const g = new GoogleGenerativeAI(key);
  const model = g.getGenerativeModel({ model: 'gemini-2.0-flash' });
  try {
    const result = await model.generateContent('Responda apenas: OK');
    console.log('SUCESSO:', result.response.text());
  } catch (e) {
    console.log('ERRO STATUS:', e.status);
    console.log('ERRO MSG:', e.message.slice(0, 300));
  }
}
check();
