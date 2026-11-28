export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Nome de usuário: 3 a 30 caracteres, letras, números, ponto e underline.
export const USERNAME_REGEX = /^[a-zA-Z0-9_.]{3,30}$/
// IPv4: quatro blocos de 0 a 255 (ex.: 192.168.10.24)
export const IPV4_REGEX =
  /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/
