require('dotenv').config();
const fs = require('fs');

async function test(imagePath) {
  const base64 = fs.readFileSync(imagePath).toString('base64');
  
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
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
            {
              "type": "text",
              "text": "What is in this image?"
            },
            {
              "type": "image_url",
              "image_url": {
                "url": `data:image/png;base64,${base64}`
              }
            }
          ]
        }
      ]
    })
  });
  
  const json = await response.json();
  console.log(JSON.stringify(json, null, 2));
}

test(process.argv[2] || 'test.png');
