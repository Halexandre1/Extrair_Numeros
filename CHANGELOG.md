# Novidades

## 2.2.0 · 2026-12-25
- **Segurança:** o leitor de código de barras e o OCR agora fazem parte do próprio app. Nenhum código é baixado de outros sites.
- O navegador passa a bloquear qualquer código ou envio de dados para fora do endereço do app.

## 2.1.1 · 2026-12-12
- Link para o LinkedIn do autor no rodapé.

## 2.1.0 · 2026-12-10
- **Imagem lida em destaque**, como no app antigo: o print ou a página do PDF aparece grande logo abaixo da área de colar (clique para ampliar). As miniaturas da fila também abrem a imagem.
- **Editar o código** em cada cartão: a imagem de origem aparece logo acima do campo para comparar, e a conferência dos dígitos se atualiza enquanto você digita (Enter salva, Esc cancela).
- **Ver imagem** em cada cartão: mostra de onde aquele código foi lido.

## 2.0.0 · 2026-12-09

Reformulação completa, com a identidade visual HAlexandre (logotipo e paleta preta, claro e escuro).

### Novo
- **PDF**: lê o texto de boletos e DANFEs em PDF (exato e instantâneo) e usa código de barras ou OCR nas páginas escaneadas.
- **Colar texto**: cole um e-mail ou documento inteiro e o app encontra os códigos.
- **Linha digitável ↔ código de barras**: converte um no outro, para boleto bancário e convênio.
- **Pix copia e cola**: lê o QR Code e mostra recebedor, cidade, valor e integridade (CRC).
- Novos tipos: chave de NFC-e, CT-e, MDF-e e outros, CNPJ alfanumérico e CPF com dígitos conferidos.
- Vencimento com "vencido há X dias" ou "vence em X dias" e total dos valores selecionados.
- Copiar sem pontuação, copiar selecionados (um por linha) e exportar CSV para o Excel.
- Links: emitente da NF-e no Consulta CNPJ, Portal da NF-e (chave já copiada) e Simples Nacional.
- Sem limite de 10 imagens por sessão. O OCR passou a ser carregado uma única vez (bem mais rápido a partir da 2ª imagem).
- Girar só quando precisa: a leitura é automática, e o botão de girar fica na miniatura. O app também tenta sozinho com a imagem deitada.
- Instalação como aplicativo. Quando instalado, aceita texto compartilhado de outros apps.

### Corrigido
- **Convênio com 3º dígito 8 ou 9** (módulo 11) era marcado como inválido, porque só o módulo 10 era usado.
- **Valor do convênio** era lido da posição errada da linha digitável.
- **Tipo do convênio** sempre aparecia como "Arrecadação c/ CNPJ", porque o app olhava o dígito errado.
- Convênio com código de barras de 44 dígitos (começa com 8) era tratado como boleto bancário inválido.
- Vencimento: agora considera as duas contagens do fator (antes e depois de 22/02/2025).
- O botão "CNPJ" pegava os 14 primeiros dígitos de qualquer número (até de um boleto). Agora usa só CNPJs reconhecidos.
- O link do Simples Nacional apontava para um endereço antigo.
- O leitor de código de barras era carregado em versão "latest" (podia mudar sozinho). Agora há versão fixa com alternativa.

### Removido
- Tailwind (CDN de desenvolvimento), Font Awesome via CDN e Google Fonts.
