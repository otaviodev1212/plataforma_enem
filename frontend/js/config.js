// Configuração do frontend.
// USE_MOCK = true  -> dados salvos no navegador (localStorage), sem backend.
// USE_MOCK = false -> usa o backend real (Render) em API_URL via fetch().
const CONFIG = {
  USE_MOCK: true,
  API_URL: "http://localhost:3000/api", // trocar pela URL do Render no deploy
};
