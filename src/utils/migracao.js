// Migrações de dados que rodam no navegador depois que o cache é carregado
// do servidor. A migração de chaves antigas do localStorage deixou de existir
// quando os dados passaram para o Neon.

function texto(valor) {
  return (valor || '').trim()
}

// Migração dos tipos de dispositivo removidos das opções ("Outro switch" e
// "Patch panel"): registros legados viram 'outro' quando têm nome/MAC/IP
// (dados preservados) ou '' (Nenhum) quando não há mais nada preenchido.
// O vínculo equivalente NÃO é gerado automaticamente — não dá para inferir
// a porta alvo — e pode ser criado manualmente no campo "Vínculos".
// Pura e idempotente: devolve quantas portas foram alteradas.
export function migrarTiposDispositivoRemovidos(salas) {
  let alteradas = 0
  for (const sala of salas || []) {
    for (const rack of sala?.racks || []) {
      for (const equipamento of rack.equipamentos || []) {
        for (const porta of equipamento.portas || []) {
          const tipo = porta.dispositivoConectado?.tipo
          if (tipo !== 'switch' && tipo !== 'patch_panel') continue
          const restante =
            texto(porta.dispositivoConectado?.nome) ||
            texto(porta.dispositivoConectado?.mac) ||
            texto(porta.dispositivoConectado?.ip)
          porta.dispositivoConectado.tipo = restante ? 'outro' : ''
          alteradas++
        }
      }
    }
  }
  return alteradas
}
