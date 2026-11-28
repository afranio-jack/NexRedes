import { handleApi } from '../server/api.js'

export const config = {
  api: {
    bodyParser: false,
  },
}

export default function handler(req, res) {
  return handleApi(req, res)
}
