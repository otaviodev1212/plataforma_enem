// Configuração do frontend: só o endereço da API. Nenhum segredo aqui (tudo o que está no front é público).
// No PC de desenvolvimento usa o backend local; publicado, usa o backend no Render.
const CONFIG = {
  API_URL: ["localhost", "127.0.0.1"].includes(location.hostname)
    ? "http://localhost:3000/api"
    : "https://plataforma-enem-4l5i.onrender.com/api",
};
