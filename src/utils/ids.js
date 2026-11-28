// Identificadores dos registros do front.
//
// O banco usa uuid como chave primária, então todo id criado no navegador
// precisa ser um UUID válido. `crypto.randomUUID` existe em navegadores
// modernos e em contexto seguro (HTTPS/localhost); o fallback abaixo cobre
// navegadores antigos ou contexto inseguro sem depender de biblioteca.
export function novoId() {
  const cripto = globalThis.crypto
  if (cripto?.randomUUID) return cripto.randomUUID()

  const bytes = new Uint8Array(16)
  if (cripto?.getRandomValues) {
    cripto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  // Versão 4 e variante RFC 4122.
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
