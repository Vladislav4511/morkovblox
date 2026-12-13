# Морковьблокс

Запуск на компьютере: `node server.js`, потом открыть http://localhost:3000
(аккаунты сохраняются в data/users.json).

На Render нужны переменные UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN,
иначе аккаунты пропадут после перезапуска.

Настройки Render: Build Command `npm install`, Start Command `npm start`.
Проверка хранилища: /health должен показать "storage":"upstash".
