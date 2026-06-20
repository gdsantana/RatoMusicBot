# Deploy com Docker

Guia completo para fazer deploy do Rato Music Bot em um homelab usando Docker Compose.

## Arquitetura

```
┌─────────────────────────────────────────────────────────────┐
│                        LAN (Bridge)                         │
│                                                             │
│  ┌──────────────────┐          ┌──────────────────┐        │
│  │   VM (Docker)    │          │   LXC (Nginx)    │        │
│  │  192.168.1.100   │          │  192.168.1.101   │        │
│  │                  │          │                  │        │
│  │  ┌────────────┐  │          │  ┌────────────┐  │        │
│  │  │ Bot :5000  │──┼──────────┼──│  Nginx     │  │        │
│  │  └────────────┘  │          │  │  :80/:443  │  │        │
│  │  ┌────────────┐  │          │  └────────────┘  │        │
│  │  │ Web :3000  │──┼──────────┼──│               │        │
│  │  └────────────┘  │          │  └───────────────┘        │
│  └──────────────────┘          └──────────────────┘        │
└─────────────────────────────────────────────────────────────┘
```

## Pré-requisitos

- Docker Engine 24+
- Docker Compose v2
- Node.js 22+ (para build local, opcional com Docker)
- pnpm 11.2.2 (gerenciado pelo Corepack dentro dos containers)

## Estrutura de arquivos

```
RatoMusicBot/
├── docker-compose.yml          # Orquestração dos serviços
├── .env                        # Variáveis de ambiente (não committar)
├── deploy/
│   ├── bot.env                 # Env do container do bot
│   ├── web.env                 # Env do container web
│   └── compose.env.example     # Exemplo para .env raiz
├── apps/
│   ├── bot/
│   │   └── Dockerfile          # Build do bot
│   └── web/
│       └── Dockerfile          # Build do web (multi-stage)
└── docs/
    └── DOCKER_DEPLOY.md        # Este arquivo
```

## Passo 1: Configurar variáveis de ambiente

### 1.1 Variáveis da raiz (compose)

Copie o exemplo e edite:

```bash
cp deploy/compose.env.example .env
```

Edite `.env`:

```bash
# Portas dos containers
API_PORT=5000
WEB_PORT=3000

# URL pública (depois do Cloudflare Tunnel)
NEXT_PUBLIC_SITE_URL=https://musica.seudominio.com

# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sua_chave_publica
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_chave_anon
```

### 1.2 Variáveis do container Bot

```bash
cp deploy/bot.env.example deploy/bot.env
```

Edite `deploy/bot.env`:

```bash
NODE_ENV=production
DISCORD_TOKEN=seu_token_discord
CLIENT_ID=seu_client_id
API_HOST=0.0.0.0
API_PORT=5000
BOT_API_TOKEN=token_forte_e_unico_aqui
```

### 1.3 Variáveis do container Web

```bash
cp deploy/web.env.example deploy/web.env
```

Edite `deploy/web.env`:

```bash
NODE_ENV=production
HOSTNAME=0.0.0.0
PORT=3000
BOT_INTERNAL_API_URL=http://rato-music-bot:5000
BOT_API_TOKEN=token_forte_e_unico_aqui  # Mesmo token do bot.env
NEXT_PUBLIC_SITE_URL=https://musica.seudominio.com
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sua_chave_publica
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_chave_anon
SUPABASE_SECRET_KEY=sua_chave_secreta
```

> **Importante:** O `BOT_API_TOKEN` deve ser idêntico em `bot.env` e `web.env`. Gere com:
> ```bash
> openssl rand -hex 32
> ```

## Passo 2: Criar rede Docker

A rede dedicada permite que o Nginx (em LXC separado) acesse os containers:

```bash
docker network create --driver bridge --subnet 172.20.0.0/16 rato-network
```

Verifique:

```bash
docker network ls | grep rato
```

## Passo 3: Build e inicialização

### 3.1 Build das imagens

```bash
cd /caminho/para/RatoMusicBot

docker compose build
```

O build é feito em duas etapas:
- **Bot:** instala dependências, compila TypeScript, prune de devDependencies
- **Web:** multi-stage build (deps → builder → runner), gera standalone do Next.js

### 3.2 Subir os containers

```bash
docker compose up -d
```

### 3.3 Verificar status

```bash
docker compose ps
```

Saída esperada:

```
NAME                STATUS          PORTS
rato-music-bot      Up (healthy)    0.0.0.0:5000->5000/tcp
rato-music-web      Up              0.0.0.0:3000->3000/tcp
```

### 3.4 Verificar logs

```bash
# Todos os serviços
docker compose logs -f

# Apenas o bot
docker compose logs -f rato-music-bot

# Apenas o web
docker compose logs -f rato-music-web
```

## Passo 4: Testar conectividade

### 4.1 Dentro da VM

```bash
# Bot API
curl http://localhost:5000/health

# Web App
curl -I http://localhost:3000
```

### 4.2 De outra máquina na LAN

```bash
# Substitua pelo IP da VM
curl http://192.168.1.100:5000/health
curl -I http://192.168.1.100:3000
```

## Passo 5: Firewall da VM

### Usando ufw

```bash
# Instalar
sudo apt install ufw -y

# Permitir SSH (evite se tranque fora)
sudo ufw allow ssh

# Permitir apenas o LXC acessar os containers
sudo ufw allow from 192.168.1.101 to any port 5000 proto tcp
sudo ufw allow from 192.168.1.101 to any port 3000 proto tcp

# Ativar
sudo ufw enable
sudo ufw status verbose
```

### Usando iptables

```bash
# Permitir apenas o LXC
sudo iptables -A INPUT -p tcp -s 192.168.1.101 --dport 5000 -j ACCEPT
sudo iptables -A INPUT -p tcp -s 192.168.1.101 --dport 3000 -j ACCEPT
sudo iptables -A INPUT -p tcp --dport 5000 -j DROP
sudo iptables -A INPUT -p tcp --dport 3000 -j DROP
```

## Passo 6: Nginx (LXC separado)

No LXC, instale e configure o Nginx como reverse proxy:

### 6.1 Instalar

```bash
sudo apt update && sudo apt install nginx -y
```

### 6.2 Configurar

```bash
sudo nano /etc/nginx/sites-available/rato-music
```

```nginx
limit_req_zone $binary_remote_addr zone=general:10m rate=30r/s;
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;

upstream web_app {
    server 192.168.1.100:3000;
    keepalive 32;
}

upstream bot_api {
    server 192.168.1.100:5000;
    keepalive 16;
}

server {
    listen 80;
    server_name musica.seudominio.com;

    # Logs
    access_log /var/log/nginx/rato-music-access.log;
    error_log  /var/log/nginx/rato-music-error.log;

    # Headers de segurança
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Web App
    location / {
        limit_req zone=general burst=50 nodelay;

        proxy_pass http://web_app;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket support
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        # Timeouts
        proxy_connect_timeout 10s;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    # Bot API
    location /api/ {
        limit_req zone=api burst=20 nodelay;

        proxy_pass http://bot_api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Health check (só rede local)
    location /health {
        proxy_pass http://bot_api/health;
        allow 192.168.1.0/24;
        deny all;
    }

    # Bloquear endpoints sensíveis
    location ~ ^/(admin|debug|metrics) {
        allow 192.168.1.0/24;
        deny all;
        return 403;
    }

    # Bloquear bots maliciosos
    location ~* /(wp-admin|wp-login|phpmyadmin) {
        return 444;
    }
}
```

### 6.3 Ativar

```bash
sudo ln -s /etc/nginx/sites-available/rato-music /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo systemctl enable nginx
```

### 6.4 Testar

```bash
curl http://192.168.1.101/health
```

## Passo 7: Cloudflare Tunnel (opcional)

Para expor a aplicação na internet sem abrir portas no firewall.

### 7.1 Instalar cloudflared

```bash
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | \
  sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null

echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] \
  https://pkg.cloudflare.com/cloudflared bookworm main" | \
  sudo tee /etc/apt/sources.list.d/cloudflared.list

sudo apt update && sudo apt install cloudflared -y
```

### 7.2 Autenticar

```bash
cloudflared tunnel login
```

Abre um URL no navegador. Faça login na Cloudflare e selecione o domínio.

### 7.3 Criar tunnel

```bash
cloudflared tunnel create rato-music
```

Anote o ID do tunnel (ex: `a1b2c3d4-e5f6-7890-abcd-ef1234567890`).

### 7.4 Configurar

```bash
sudo mkdir -p /root/.cloudflared
sudo nano /root/.cloudflared/config.yml
```

```yaml
tunnel: <ID_DO_TUNNEL>
credentials-file: /root/.cloudflared/<ID_DO_TUNNEL>.json

ingress:
  - hostname: musica.seudominio.com
    service: http://localhost:80
  - service: http_status:404
```

### 7.5 Mapear DNS

```bash
cloudflared tunnel route dns rato-music musica.seudominio.com
```

### 7.6 Testar

```bash
cloudflared tunnel run rato-music
```

Acesse `https://musica.seudominio.com` e verifique se funciona.

### 7.7 Instalar como serviço

```bash
sudo cloudflared service install
sudo systemctl enable cloudflared
sudo systemctl start cloudflared
```

## Comandos úteis

### Gerenciamento

```bash
# Subir containers
docker compose up -d

# Parar containers
docker compose down

# Rebuild (após alterações no código)
docker compose build --no-cache
docker compose up -d

# Ver logs em tempo real
docker compose logs -f

# Reiniciar um serviço específico
docker compose restart rato-music-bot

# Entrar no container (debug)
docker compose exec rato-music-bot sh
docker compose exec rato-music-web sh
```

### Limpeza

```bash
# Remover containers e redes
docker compose down

# Remover containers, redes e volumes
docker compose down -v

# Remover imagens buildadas
docker image prune -a

# Limpar tudo (cuidado)
docker system prune -a --volumes
```

### Monitoramento

```bash
# Status dos containers
docker compose ps

# Uso de recursos
docker stats

# Tamanho das imagens
docker images | grep rato
```

## Troubleshooting

### Container não sobe

```bash
# Ver logs detalhados
docker compose logs rato-music-bot

# Verificar se o .env existe
ls -la deploy/*.env

# Testar build manualmente
docker compose build --progress=plain
```

### Não acessa de outra máquina

1. Verificar se as portas estão bindadas em `0.0.0.0`:
   ```bash
   docker compose ps
   # Deve mostrar: 0.0.0.0:5000->5000/tcp
   ```

2. Verificar firewall:
   ```bash
   sudo ufw status
   ```

3. Verificar se a VM e a outra máquina estão na mesma rede:
   ```bash
   ip addr show
   ```

### Nginx retorna 502 Bad Gateway

1. Verificar se os containers estão rodando:
   ```bash
   docker compose ps
   ```

2. Verificar se o Nginx consegue acessar o IP da VM:
   ```bash
   curl http://192.168.1.100:3000
   curl http://192.168.1.100:5000/health
   ```

3. Verificar logs do Nginx:
   ```bash
   sudo tail -f /var/log/nginx/rato-music-error.log
   ```

### Cloudflare Tunnel não conecta

1. Verificar se o serviço está rodando:
   ```bash
   sudo systemctl status cloudflared
   ```

2. Verificar logs:
   ```bash
   sudo journalctl -u cloudflared -f
   ```

3. Testar manualmente:
   ```bash
   cloudflared tunnel run rato-music
   ```

### Bot não conecta no Discord

1. Verificar o token:
   ```bash
   docker compose exec rato-music-bot env | grep DISCORD
   ```

2. Verificar logs do bot:
   ```bash
   docker compose logs -f rato-music-bot | grep -i "error\|ready\|login"
   ```

## Segurança

- Nunca commite `.env`, `bot.env` ou `web.env` no git
- Use tokens fortes e únicos (gerados com `openssl rand -hex 32`)
- Restringe portas 5000/3000 apenas ao IP do Nginx (firewall)
- Use HTTPS via Cloudflare para acesso externo
- Mantenha os containers atualizados (`docker compose pull && docker compose up -d`)
