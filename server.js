// server.js
// Simple WebSocket server for Virus Fever v0
// Usage:
//   npm init -y
//   npm install express ws
//   node server.js
//
// Deploy on Railway/Render/Heroku (set PORT env). Use wss:// in production (TLS).

const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const PORT = process.env.PORT || 8080;
const MAX_PLAYERS = 100;
const MAP_SIZE = 4000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const players = new Map(); // id -> {id, ws?, x,y,mass,color,name,isBot,type}
const foods = [];

// helpers
function rand(min,max){ return Math.random()*(max-min)+min; }
function addFood(count){
  for(let i=0;i<count;i++){
    foods.push({x:rand(-MAP_SIZE/2,MAP_SIZE/2), y:rand(-MAP_SIZE/2,MAP_SIZE/2), mass:1, id:'f'+Math.random().toString(36).slice(2,9)});
  }
}
addFood(400);

function spawnBot(id, type){
  players.set(id, { id, x: rand(-MAP_SIZE/2,MAP_SIZE/2), y: rand(-MAP_SIZE/2,MAP_SIZE/2), mass: rand(6,18), color: '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0'), name: 'Bot', isBot:true, type });
}

function fillWithBots(){
  // count current real players
  const current = Array.from(players.values()).filter(p=>!p.isBot).length;
  const toHave = Math.max(0, MAX_PLAYERS - current);
  const existingBots = Array.from(players.values()).filter(p=>p.isBot).length;
  const need = Math.max(0, toHave - existingBots);
  for(let i=0;i<need;i++){
    const id = 'bot_'+Date.now().toString(36)+'_'+i;
    const r = Math.random();
    let type = 'pass';
    if(r < 0.05) type = 'pro';
    else if(r < 0.05 + 0.15) type = 'inter';
    spawnBot(id, type);
  }
}
fillWithBots();

// WebSocket handling
wss.on('connection', function connection(ws){
  ws.isAlive = true;
  ws.on('pong', ()=>{ ws.isAlive = true });

  ws.on('message', function incoming(message){
    try{
      const data = JSON.parse(message.toString());
      if(data.type === 'join'){
        players.set(data.id, { ws, id: data.id, x:0, y:0, mass:10, color: data.color || '#ff5c5c', name: data.name || 'Jugador', isBot:false });
        console.log('join', data.name, data.id);
        // respond initial state
        const init = { type: 'init', foods };
        ws.send(JSON.stringify(init));
        fillWithBots();
      } else if(data.type === 'update'){
        const p = players.get(data.id);
        if(p){
          p.x = data.x; p.y = data.y; p.mass = data.mass;
        }
      }
    }catch(e){
      console.warn('message parse error', e);
    }
  });

  ws.on('close', ()=>{
    // remove that player's entry (if present)
    for(const [id,p] of players){
      if(p.ws === ws){
        players.delete(id);
        break;
      }
    }
    fillWithBots();
  });
});

// simple server-side collision / tick and broadcast
const EAT_RATIO = 1.1;
setInterval(()=>{
  // simple PvP eating
  const arr = Array.from(players.values());
  for(let i=0;i<arr.length;i++){
    for(let j=i+1;j<arr.length;j++){
      const A = arr[i]; const B = arr[j];
      if(!A || !B) continue;
      const dx = A.x - B.x, dy = A.y - B.y;
      const d2 = dx*dx + dy*dy;
      const rA = Math.sqrt(Math.max(1,A.mass))*6;
      const rB = Math.sqrt(Math.max(1,B.mass))*6;
      if(d2 < (rA + rB) * (rA + rB)){
        if(A.mass > B.mass * EAT_RATIO){
          A.mass += B.mass*0.8;
          players.delete(B.id);
          if(B.ws) try{ B.ws.close(); }catch(e){}
        } else if(B.mass > A.mass * EAT_RATIO){
          B.mass += A.mass*0.8;
          players.delete(A.id);
          if(A.ws) try{ A.ws.close(); }catch(e){}
        }
      }
    }
  }

  // simple bot movement: random walk (server-side bots)
  for(const p of players.values()){
    if(p.isBot){
      if(!p._t) p._t = 0;
      p._t += 1;
      if(p._t % 20 === 0){
        // pick a direction by modifying x/y slightly
        p.x += rand(-60,60);
        p.y += rand(-60,60);
        p.x = Math.max(-MAP_SIZE/2, Math.min(MAP_SIZE/2, p.x));
        p.y = Math.max(-MAP_SIZE/2, Math.min(MAP_SIZE/2, p.y));
      }
    }
  }

  // broadcast snapshot
  const snap = { type: 'snapshot', players: [], foods };
  for(const [id,p] of players){
    snap.players.push({ id: p.id, x: p.x, y: p.y, mass: p.mass, color: p.color, name: p.name, isBot: !!p.isBot });
  }
  const payload = JSON.stringify(snap);
  wss.clients.forEach(c=>{ if(c.readyState === WebSocket.OPEN) c.send(payload); });

  // ensure bots present
  fillWithBots();
}, 1000/20);

// keepalive ping
const interval = setInterval(function ping(){
  wss.clients.forEach(function each(ws){
    if(ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping(()=>{});
  });
}, 30000);

server.listen(PORT, ()=>{ console.log('Server listening on', PORT); });
