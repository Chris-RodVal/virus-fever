# backend/main.py
from fastapi import FastAPI, WebSocket, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import asyncio
import random

# --- Configuración ---
WIDTH, HEIGHT = 1600, 900
BOT_COUNT = 50
INITIAL_SIZE = 15

app = FastAPI()

# Montar el directorio frontend/ para servir index.html
app.mount("/static", StaticFiles(directory="frontend"), name="static")

class Player(BaseModel):
    id: str
    x: int
    y: int
    size: float
    color: str
    is_bot: bool = False

class Food(BaseModel):
    x: int
    y: int
    size: float = 3
    color: str = "#FF00FF" # Magenta para diferenciar

# --- Estado del Juego ---
players = {} # {'websocket_id': Player_instance}
bots = {}    # {'bot_id': Player_instance}
food = []

def generate_bots():
    global bots
    for i in range(BOT_COUNT):
        bot_id = f"bot_{i}"
        
        # Asignar personalidad según tu solicitud
        if i < BOT_COUNT * 0.05:
            intelligence = 'aggressive' # 5% más inteligentes/peligrosos
        elif i < BOT_COUNT * 0.20:
            intelligence = 'intermediate' # 15% intermedio
        else:
            intelligence = 'passive' # 80% pasivos
        
        bots[bot_id] = Player(
            id=bot_id,
            x=random.randint(0, WIDTH),
            y=random.randint(0, HEIGHT),
            size=INITIAL_SIZE,
            color=f"#{random.randint(0, 0xFFFFFF):06x}",
            is_bot=True,
            intelligence=intelligence # Propiedad custom
        )

def generate_food(count=200):
    global food
    food = [
        Food(x=random.randint(0, WIDTH), y=random.randint(0, HEIGHT))
        for _ in range(count)
    ]

# --- Lógica de Juego y Bots ---
async def game_loop():
    while True:
        # Lógica de Bots (Simplificada)
        for bot_id, bot in bots.items():
            if bot.intelligence == 'aggressive':
                # Busca al jugador más cercano (simplificado)
                if players:
                    target_player = list(players.values())[0] 
                    # Movimiento simple hacia el objetivo (simulación de 'peligro')
                    if bot.x < target_player.x: bot.x += 1
                    if bot.x > target_player.x: bot.x -= 1
                    if bot.y < target_player.y: bot.y += 1
                    if bot.y > target_player.y: bot.y -= 1
            
            # Lógica para comer comida y otros jugadores (simplificada - DEBES IMPLEMENTAR LA DETECCIÓN DE COLISIÓN COMPLETA)
            # ... (TBD: Detección de colisión y crecimiento)

        # Enviar estado a todos los clientes (broadcast)
        all_entities = list(players.values()) + list(bots.values()) + food
        state = [entity.dict() for entity in all_entities]
        
        for player_id in players:
            try:
                await players[player_id].websocket.send_json({"state": state, "map_size": (WIDTH, HEIGHT)})
            except RuntimeError:
                # Manejar desconexión
                del players[player_id]

        await asyncio.sleep(0.033) # 30 FPS

# --- Inicialización ---
generate_bots()
generate_food()
asyncio.create_task(game_loop())

# --- Rutas ---
@app.get("/")
async def get_index(request: Request):
    # Sirve el index.html
    with open("frontend/index.html", "r") as f:
        html_content = f.read()
    return HTMLResponse(content=html_content)

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    player_id = websocket.cookies.get("session_id", str(random.getrandbits(16))) # ID simple
    
    # Crear nuevo jugador
    new_player = Player(
        id=player_id,
        x=random.randint(0, WIDTH),
        y=random.randint(0, HEIGHT),
        size=INITIAL_SIZE,
        color=f"#{random.randint(0, 0xFFFFFF):06x}",
    )
    new_player.websocket = websocket # Añadir el objeto websocket directamente
    players[player_id] = new_player
    
    print(f"Jugador conectado: {player_id}")

    try:
        while True:
            data = await websocket.receive_json()
            # Mover el jugador según el input del cliente (data['mouse_x'], data['mouse_y'])
            # Lógica de movimiento: DEBES IMPLEMENTAR UN MOVIMIENTO SUAVE Y CON LÍMITE DE VELOCIDAD
            if 'mouse_x' in data and 'mouse_y' in data:
                # Por simplicidad, el cliente enviará la posición de destino
                players[player_id].x = data['mouse_x']
                players[player_id].y = data['mouse_y']

    except Exception as e:
        print(f"Jugador desconectado {player_id}: {e}")
    finally:
        if player_id in players:
            del players[player_id]

# requirements.txt
# uvicorn[standard]
# fastapi
# pydantic
