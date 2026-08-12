// Entrypoint serverless de Vercel. El runtime de Node detecta un modulo que
// exporta una app de Express (o cualquier (req, res) => ...) y la invoca por
// request, sin necesidad de app.listen.
import app from '../src/app.js'

export default app
