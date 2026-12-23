# ULEVO_STOP_6.8_ENV_TEMPLATE
# Copiar apenas os NOMES para o gestor de Secrets do ambiente de produção.
# NÃO colocar secrets reais neste ficheiro nem no repositório Git.

# --- Obrigatórias em Produção ---
NODE_ENV="production"
# Gerar com: openssl rand -hex 32 (mínimo 32 caracteres aleatórios)
SESSION_SECRET="<GERAR_COM_OPENSSL_RAND_HEX_32>"

# --- Aplicação & Domínio ---
PORT="3000"
APP_URL="https://<SEU_DOMINIO_PUBLICO>"
ALLOWED_ORIGIN="https://<SEU_DOMINIO_PUBLICO>"
# Opcional: origens adicionais separadas por vírgula
ALLOWED_ORIGINS=""

# --- IA Server-Side ---
GEMINI_API_KEY="<SUA_CHAVE_GEMINI_REAL>"

# --- Administração (NÃO alterar sem confirmação explícita do proprietário) ---
# Nota: confirmar alinhamento com isSuperAdmin() em firestore.rules
ADMIN_EMAIL="<EMAIL_SUPER_ADMIN_OFICIAL_CONFIRMADO>"
SECONDARY_ADMIN_EMAILS=""

# --- Escala & Redis Remoto (Upstash TCP TLS) ---
# Manter "false" até UPSTASH_REDIS_URL estar validado com syncMode: upstash_remote
MULTI_INSTANCE="false"
REDIS_PROVIDER="upstash"
# Formato TCP TLS (NÃO usar URL REST https://)
UPSTASH_REDIS_URL="rediss://default:<PASSWORD_REAL>@<HOST_UPSTASH>:6379"
# Alternativa (apenas password se o host padrão for usado):
# UPSTASH_REDIS_PASSWORD="<PASSWORD_REAL>"
REDIS_TLS_REJECT_UNAUTHORIZED="true"

# --- Timeouts Seguros (Valores Padrão Recomendados) ---
REDIS_CONNECT_TIMEOUT_MS="10000"
REDIS_COMMAND_TIMEOUT_MS="5000"
REDIS_HEALTH_CHECK_INTERVAL_MS="60000"
REDIS_KEEPALIVE_MS="15000"
REDIS_MAX_RECONNECT_DELAY_MS="5000"
