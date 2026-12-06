// Histórico de versões mostrado na tela animada "Novidades" (Ajuda → Novidades da versão).
export interface Release { v: string; date: string; title: string; items: { icon: string; text: string }[] }

export const RELEASES: Release[] = [
  { v: "0.14.0-alpha", date: "2026-12-06", title: "Compor junto, ao vivo", items: [
    { icon: "👥", text: "Colaborar: gere um link e edite a mesma partitura com outras pessoas em tempo real" },
    { icon: "↩", text: "Desfazer volta só as suas edições — o que o colega fez fica" },
    { icon: "🔒", text: "Só quem tem o link entra; encerrar ou trocar o link corta o acesso na hora" },
    { icon: "🧹", text: "Excluir a conta agora apaga também os áudios, gravações e faixas do servidor (LGPD)" },
    { icon: "🗄", text: "Banco com migrações versionadas: atualizações futuras do esquema sem risco" } ] },
  { v: "0.13.0-alpha", date: "2026-11-30", title: "Notas longas escritas do jeito certo + jogo mais limpo", items: [
    { icon: "𝅗𝅥", text: "Captura e transcrição: nota longa vira UMA nota (pontuada ou ligada), não várias figurinhas" },
    { icon: "🎯", text: "Ritmo mais provável (cabeça do tempo primeiro), legato e alturas na tonalidade" },
    { icon: "⁀", text: "Ligaduras desenhadas na partitura, inclusive entre compassos e linhas" },
    { icon: "👂", text: "Jogo: ouvir a música, equalização e ajustes só no ⚙" },
    { icon: "🎶", text: "Clarinete no jogo e ícones animados" } ] },
  { v: "0.12.1-alpha", date: "2026-11-30", title: "Atualização automática mais robusta", items: [
    { icon: "🛠", text: "A atualização não trava mais quando a pasta .git fica com dono misturado (rodar como root)" } ] },
  { v: "0.12.0-alpha", date: "2026-11-30", title: "Jogos: toque no seu instrumento", items: [
    { icon: "🎮", text: "Área de jogos (desktop › Jogos e Aprender › 🎮): Piano Fall, notas caindo estilo Tetris" },
    { icon: "🎤", text: "Toque no SEU instrumento: o microfone reconhece a nota (ou o acorde) e conta como apertar a tecla" },
    { icon: "🎻", text: "Piano, violão, guitarra, baixo, violino, violoncelo, flauta, sax, trompete e voz — com timbre e digitação de cada um" },
    { icon: "🎶", text: "Voz: letra em karaokê, trilha de afinação em ondas e um tom que reproduz a frequência que você canta" },
    { icon: "🎼", text: "Jogue com a sua própria composição (melodia e letra)" } ] },
  { v: "0.11.0-alpha", date: "2026-11-29", title: "Atualização destravada + tela de novidades", items: [
    { icon: "🛠", text: "Corrigido o CI que bloqueava as atualizações do servidor desde a 0.8.2 (faltava scipy nos testes)" },
    { icon: "✨", text: "Tela de versão animada: o que mudou em cada versão, com o Maestro apresentando" },
    { icon: "🔎", text: "Aviso quando o site e o servidor estão em versões diferentes" } ] },
  { v: "0.10.0-alpha", date: "2026-11-24", title: "Gravação polifônica, orquestra e modo Aprender", items: [
    { icon: "📷", text: "Fotos de partitura lidas por IA com visão (corrige “Arquivo não encontrado”)" },
    { icon: "⬇", text: "Entrada única: áudio, vídeo, foto ou cifra no mesmo lugar" },
    { icon: "🎤", text: "Gravar: uma ou várias notas, duas mãos, duração real e pontuadas, limpeza de ruído" },
    { icon: "🎼", text: "Modo orquestra: cada timbre numa camada, ao vivo e em áudios" },
    { icon: "🏆", text: "Aprender: execução (esperar por mim / no tempo) e desafios de composição" },
    { icon: "↔", text: "Vista horizontal contínua e compassos infinitos ou com limite" } ] },
  { v: "0.9.0-alpha", date: "2026-11-23", title: "A Composição no centro + Estudo", items: [
    { icon: "🎼", text: "Composição como palco central, abas verticais coloridas e barra de estudo" },
    { icon: "🎻", text: "Multi-instrumentos, arpejos, solo com o motivo do tema e ornamentos" },
    { icon: "🔍", text: "Análise: motivo rítmico, módulos A/A'/B e harmonização recomendada" },
    { icon: "🤖", text: "O Maestro explica a teoria do tema" } ] },
  { v: "0.8.5-alpha", date: "2026-11-23", title: "Projetos salvos", items: [
    { icon: "📁", text: "Pasta “Projetos salvos” no desktop; ⌘S salva na conta ou no navegador" } ] },
  { v: "0.8.4-alpha", date: "2026-11-23", title: "Guia do leitor", items: [
    { icon: "▼", text: "Compasso em execução destacado e cursor de leitura" },
    { icon: "4·3·2·1", text: "Gravação com contagem, do início ou do cursor" } ] },
  { v: "0.8.3-alpha", date: "2026-11-23", title: "Camadas vinculadas e painéis em abas", items: [
    { icon: "🔗", text: "Compassos até o fim da gravação; ocultar gravação e notas juntas" },
    { icon: "🎨", text: "Cor de cada camada sobre os compassos" },
    { icon: "📹", text: "Chamada minimizada estilo Zoom" } ] },
  { v: "0.8.2-alpha", date: "2026-11-23", title: "audio2score e afinador", items: [
    { icon: "🎵", text: "Motor audio2score no servidor e transcrição no navegador como reserva" },
    { icon: "🎚", text: "Afinador que separa a sua entrada do som do sistema" } ] },
  { v: "0.8.1-alpha", date: "2026-11-23", title: "Compor ao vivo", items: [
    { icon: "🎹", text: "Loop com microfone, MIDI ou teclado da tela; interface com ícones 3D" } ] },
];
