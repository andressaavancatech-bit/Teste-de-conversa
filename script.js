// 1. CONECTAR COM O FIREBASE
const firebaseConfig = {
    apiKey: "AIzaSyBl01o4JkDD2Os7Y7Epy1F1VRFqymJch1o",
    authDomain: "projetochat-1a639.firebaseapp.com",
    projectId: "projetochat-1a639",
    storageBucket: "projetochat-1a639.firebasestorage.app",
    messagingSenderId: "1081468051550",
    appId: "1:1081468051550:web:7ab92937dc09e1164c54cf"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const servers = {
    iceServers: [{ urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }]
};

// 2. SELECIONA OS ELEMENTOS DA TELA
const campoTexto = document.getElementById('message');
const btnEnviar = document.getElementById('send-btn');
const caixaMensagens = document.getElementById('chat-box');

// Elementos de Login Local
const campoLoginNome = document.getElementById('login-username');
const loginBtn = document.getElementById('login-btn');
const logoutBtn = document.getElementById('logout-btn');
const userInfoSection = document.getElementById('user-info');
const authPromptSection = document.getElementById('auth-prompt');
const userPhotoEl = document.getElementById('user-photo');
const userNameEl = document.getElementById('user-display-name');

// Elementos de Grupos e Convites
const groupActionsSection = document.getElementById('group-actions');
const newGroupNameInput = document.getElementById('new-group-name');
const createGroupBtn = document.getElementById('create-group-btn');
const inviteCodeInput = document.getElementById('invite-code-input');
const joinGroupBtn = document.getElementById('join-group-btn');
const chatListContainer = document.getElementById('chat-list');
const currentChatTitle = document.getElementById('current-chat-title');
const currentGroupInvite = document.getElementById('current-group-invite');
const inviteCodeDisplay = document.getElementById('invite-code-display');

// Elementos de Emoji e Chamada
const emojiBtn = document.getElementById('emoji-btn');
const startCallBtn = document.getElementById('start-call-btn');
const hangupBtn = document.getElementById('hangup-btn');
const videoGrid = document.getElementById('video-grid');
const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');

const bgColorPicker = document.getElementById('bg-color-picker');
const bubbleThemePicker = document.getElementById('bubble-theme-picker');

// Variáveis de Estado
let tomBalaoAtual = 'theme-blue';
let usuarioAtual = null;
let idGrupoAtual = "geral"; // Monitora qual grupo está ativo na tela
let unsubscribeMensagens = null; // Guarda o cancelador de escuta do chat antigo

const listaEmojis = ['😀', '😂', '😍', '👍', '🔥', '🎉', '🚀', '👀', '❤️'];
let indexEmoji = 0;

let localStream = null;
let remoteStream = null;
let peerConnection = null;
let listenerChamada = null;

// Lista local dos grupos que o usuário adicionou ou criou nesta sessão
let meusGrupos = [{ id: "geral", nome: "Geral" }];

// 3. LOGICA DE LOGIN / LOGOUT
function gerenciarEstadoInterface(usuario) {
    if (usuario) {
        usuarioAtual = usuario;
        userNameEl.textContent = usuario.displayName;
        userPhotoEl.src = usuario.photoURL;

        userInfoSection.classList.remove('hidden');
        authPromptSection.classList.add('hidden');
        groupActionsSection.classList.remove('hidden');

        campoTexto.disabled = false;
        btnEnviar.disabled = false;
        startCallBtn.disabled = false;

        renderizarListaGrupos();
        escutarMensagensDoGrupo(idGrupoAtual);
        ouvirChamadasEntrantes();
    } else {
        usuarioAtual = null;
        userInfoSection.classList.add('hidden');
        authPromptSection.classList.remove('hidden');
        groupActionsSection.classList.add('hidden');

        campoTexto.disabled = true;
        btnEnviar.disabled = true;
        startCallBtn.disabled = true;
        campoTexto.value = '';
        campoLoginNome.value = '';

        if (unsubscribeMensagens) unsubscribeMensagens();
        if (listenerChamada) listenerChamada();
        desligarChamada();
    }
}

loginBtn.addEventListener('click', () => {
    const nomeInformado = campoLoginNome.value.trim();
    if (nomeInformado === '') {
        alert('Por favor, digite um nome para entrar.');
        return;
    }
    const primeiraLetra = nomeInformado.charAt(0).toUpperCase();
    const fotoGerada = `https://ui-avatars.com/api/?name=${primeiraLetra}&background=0288d1&color=fff&rounded=true`;

    gerenciarEstadoInterface({ displayName: nomeInformado, photoURL: fotoGerada });
});

logoutBtn.addEventListener('click', () => {
    gerenciarEstadoInterface(null);
});

// 4. LOGICA DE CRIAR GRUPO E USAR CONVITE
createGroupBtn.addEventListener('click', async () => {
    const nomeGrupo = newGroupNameInput.value.trim();
    if (nomeGrupo === '') {
        alert('Digite um nome para o grupo!');
        return;
    }

    // Cria o grupo no Firestore
    const docRef = await db.collection('grupos').add({
        nome: nomeGrupo,
        criadoPor: usuarioAtual.displayName,
        criadoEm: firebase.firestore.FieldValue.serverTimestamp()
    });

    // O próprio ID gerado pelo Firebase vira o Código do Convite!
    alert(`Grupo criado com sucesso! Compartilhe o código do convite: ${docRef.id}`);

    meusGrupos.push({ id: docRef.id, nome: nomeGrupo });
    newGroupNameInput.value = '';
    renderizarListaGrupos();
    mudarDeGrupo(docRef.id, nomeGrupo);
});

joinGroupBtn.addEventListener('click', async () => {
    const codigoConvite = inviteCodeInput.value.trim();
    if (codigoConvite === '') {
        alert('Digite o código do convite!');
        return;
    }

    // Busca o grupo correspondente ao convite no Firestore
    db.collection('grupos').doc(codigoConvite).get().then((doc) => {
        if (doc.exists) {
            const dadosGrupo = doc.data();

            // Verifica se o usuário já não adicionou esse grupo antes
            if (!meusGrupos.some(g => g.id === doc.id)) {
                meusGrupos.push({ id: doc.id, nome: dadosGrupo.nome });
                renderizarListaGrupos();
            }

            inviteCodeInput.value = '';
            mudarDeGrupo(doc.id, dadosGrupo.nome);
            alert(`Você entrou no grupo: ${dadosGrupo.nome}`);
        } else {
            alert('Convite inválido ou Grupo não encontrado.');
        }
    }).catch((error) => {
        alert('Erro ao buscar convite: ' + error.message);
    });
});

// Atualiza visualmente a lista de grupos na barra lateral
function renderizarListaGrupos() {
    chatListContainer.innerHTML = '';
    meusGrupos.forEach((grupo) => {
        const li = document.createElement('li');
        li.classList.add('chat-item');
        if (grupo.id === idGrupoAtual) li.classList.add('active');
        li.textContent = `# ${grupo.nome}`;
        li.setAttribute('data-group-id', grupo.id);

        li.addEventListener('click', () => {
            mudarDeGrupo(grupo.id, grupo.nome);
        });
        chatListContainer.appendChild(li);
    });
}

function mudarDeGrupo(id, nome) {
    idGrupoAtual = id;
    currentChatTitle.textContent = `💬 Chat da Turma (# ${nome})`;

    // Se não for o grupo geral, exibe o código do convite no cabeçalho
    if (id !== "geral") {
        currentGroupInvite.classList.remove('hidden');
        inviteCodeDisplay.textContent = id;
    } else {
        currentGroupInvite.classList.add('hidden');
    }

    renderizarListaGrupos();
    escutarMensagensDoGrupo(id);
}

// 5. MENSAGENS FILTRADAS POR GRUPO
function escutarMensagensDoGrupo(grupoId) {
    if (unsubscribeMensagens) unsubscribeMensagens(); // Cancela o grupo anterior

    // Escuta em tempo real apenas mensagens que pertencem ao grupoId atual
    unsubscribeMensagens = db.collection("mensagens")
        .where("grupoId", "==", grupoId)
        .orderBy("criadoEm", "asc")
        .onSnapshot((snapshot) => {
            caixaMensagens.innerHTML = '';
            snapshot.forEach((doc) => {
                const mensagem = doc.data();
                if (mensagem.autor && mensagem.texto) {
                    const divMsg = document.createElement('div');
                    divMsg.classList.add('msg', tomBalaoAtual);
                    const foto = mensagem.fotoUrl || 'https://via.placeholder.com/30';

                    divMsg.innerHTML = `
                        <img class="msg-avatar" src="${foto}" alt="Avatar">
                        <div class="msg-body">
                            <span class="msg-user">${mensagem.autor}</span>
                            ${mensagem.texto}
                        </div>
                    `;
                    caixaMensagens.appendChild(divMsg);
                }
            });
            caixaMensagens.scrollTop = caixaMensagens.scrollHeight;
        });
}

function enviarMensagem() {
    if (!usuarioAtual) return;

    const texto = campoTexto.value.trim();
    if (texto === '') return;

    db.collection("mensagens").add({
        autor: usuarioAtual.displayName,
        texto: texto,
        fotoUrl: usuarioAtual.photoURL,
        grupoId: idGrupoAtual, // Vincula a mensagem ao grupo ativo!
        criadoEm: firebase.firestore.FieldValue.serverTimestamp()
    });

    campoTexto.value = '';
}

btnEnviar.addEventListener('click', enviarMensagem);
campoTexto.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') enviarMensagem();
});

// 6. EMOJIS E CUSTOMIZAÇÃO
emojiBtn.addEventListener('click', () => {
    if (campoTexto.disabled) return;
    const emoji = listaEmojis[indexEmoji];
    campoTexto.value += emoji;
    campoTexto.focus();
    indexEmoji = (indexEmoji + 1) % listaEmojis.length;
});

bgColorPicker.addEventListener('input', (e) => {
    document.body.style.backgroundColor = e.target.value;
});

bubbleThemePicker.addEventListener('change', (e) => {
    tomBalaoAtual = `theme-${e.target.value}`;
    const baloes = document.querySelectorAll('.msg');
    baloes.forEach((balao) => {
        balao.className = `msg ${tomBalaoAtual}`;
    });
});

// 7. CHAMADAS DE VÍDEO (Usa a sala padrão adaptada)
async function iniciarMidia() {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    remoteStream = new MediaStream();
    localVideo.srcObject = localStream;
    remoteVideo.srcObject = remoteStream;
    peerConnection = new RTCPeerConnection(servers);
    localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));
    peerConnection.ontrack = (event) => {
        event.streams[0].getTracks().forEach((track) => remoteStream.addTrack(track));
    };
}

startCallBtn.addEventListener('click', async () => {
    startCallBtn.classList.add('hidden');
    hangupBtn.classList.remove('hidden');
    videoGrid.classList.remove('hidden');
    await iniciarMidia();
    const offerDescription = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offerDescription);

    const chamadaDados = {
        offer: { type: offerDescription.type, sdp: offerDescription.sdp },
        status: "criada",
        de: usuarioAtual.displayName
    };
    await db.collection('chamadas').doc("chamada_" + idGrupoAtual).set(chamadaDados);

    db.collection('chamadas').doc("chamada_" + idGrupoAtual).onSnapshot((snapshot) => {
        const data = snapshot.data();
        if (data && data.answer && !peerConnection.currentRemoteDescription) {
            const answerDescription = new RTCSessionDescription(data.answer);
            peerConnection.setRemoteDescription(answerDescription);
        }
    });
});

function ouvirChamadasEntrantes() {
    if (listenerChamada) listenerChamada();
    listenerChamada = db.collection('chamadas').doc("chamada_" + idGrupoAtual).onSnapshot(async (snapshot) => {
        const data = snapshot.data();
        if (data && data.status === "criada" && data.de !== usuarioAtual.displayName && !peerConnection) {
            if (confirm(`${data.de} está te ligando neste grupo! Deseja aceitar?`)) {
                startCallBtn.classList.add('hidden');
                hangupBtn.classList.remove('hidden');
                videoGrid.classList.remove('hidden');
                await iniciarMidia();
                const offerDescription = new RTCSessionDescription(data.offer);
                await peerConnection.setRemoteDescription(offerDescription);
                const answerDescription = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answerDescription);
                await db.collection('chamadas').doc("chamada_" + idGrupoAtual).update({
                    answer: { type: answerDescription.type, sdp: answerDescription.sdp },
                    status: "atendida"
                });
            } else {
                db.collection('chamadas').doc("chamada_" + idGrupoAtual).delete();
            }
        }
        if (!data && localStream) desligarChamada();
    });
}

function desligarChamada() {
    if (localStream) { localStream.getTracks().forEach(track => track.stop()); localStream = null; }
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    startCallBtn.classList.remove('hidden');
    hangupBtn.classList.add('hidden');
    videoGrid.classList.add('hidden');
    localVideo.srcObject = null;
    remoteVideo.srcObject = null;
}

hangupBtn.addEventListener('click', async () => {
    desligarChamada();
    await db.collection('chamadas').doc("chamada_" + idGrupoAtual).delete();
});

// Inicialização
gerenciarEstadoInterface(null);