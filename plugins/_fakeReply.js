export async function before(m, { conn }) {

  const nam = `✨ ${(global.botName || 'Senna Bot').toUpperCase()} ✨`

  global.fwc = {
    contextInfo: {
      isForwarded: false
    }
  }

}
