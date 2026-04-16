require('dotenv').config();
const Groq = require('groq-sdk');
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

async function listModels() {
  const models = await groq.models.list();
  console.log(models.data.map(m => m.id).filter(id => id.includes('vision') || id.includes('11b') || id.includes('llama')));
}
listModels();
