<div align="center">

<img src="assets/img/icon-512.png" width="96" alt="Logotipo HAlexandre">

# Extrator e Editor PRO

**Extraia e valide boletos, chaves de NF-e, Pix, CNPJ e CPF a partir de prints, fotos, PDFs ou texto, direto no navegador.**

[**Abrir o aplicativo**](https://halexandre1.github.io/Extrair_Numeros/) · [O que ele lê](#o-que-ele-lê) · [Como funciona](#como-funciona) · [Novidades](CHANGELOG.md)

![Versão](https://img.shields.io/badge/versão-2.1.0-0a0a0a) ![Leitura local](https://img.shields.io/badge/leitura-no%20navegador-10b981) ![PWA](https://img.shields.io/badge/PWA-instalável-0ea5e9)

<img src="docs/tela-inicial.png" alt="Tela inicial do Extrator e Editor PRO" width="860">

</div>

---

## O que ele lê

| Documento | O que o app mostra |
|---|---|
| **Boleto bancário** (linha digitável de 47 ou código de barras de 44 dígitos) | Linha digitável e código de barras (converte um no outro), conferência dos dígitos, banco, valor e vencimento, com "vencido há X dias" ou "vence em X dias" |
| **Convênio / arrecadação** (contas de consumo e tributos, 48 ou 44 dígitos) | Linha e código de barras, conferência pelo módulo 10 ou módulo 11 (conforme o código), segmento, valor e código da empresa |
| **Chave de acesso** de NF-e, NFC-e, CT-e, MDF-e | Estado, mês e ano, emitente (com link para o [Consulta CNPJ](https://halexandre1.github.io/ConsultaCNPJ/)), série, número e link para o Portal da NF-e |
| **Pix copia e cola** (QR Code) | Recebedor, cidade, valor, chave e verificação de integridade (CRC) |
| **CNPJ** (inclusive o novo formato com letras) e **CPF** | Conferência dos dígitos e atalhos de consulta |

## Como funciona

1. **Cole** (Ctrl+V) um print, **arraste** imagens ou PDFs, ou **cole o texto** de um e-mail ou documento.
2. O app procura os códigos, nesta ordem:
   - **texto do PDF**, que é exato e instantâneo;
   - **código de barras ou QR Code** da imagem;
   - **leitura óptica (OCR)** dos números, se ainda não tiver encontrado nada.
3. Cada código vira um cartão com os dados e botões de **copiar sem pontuação**, o formato aceito pelos bancos e sites oficiais. A imagem lida aparece em destaque, e o botão **Editar** do cartão mostra a imagem de origem acima do campo: você corrige um dígito e vê na hora se o código passou a conferir.
4. Depois você pode **copiar os selecionados** (um por linha) ou **baixar um CSV** para o Excel. Quando há mais de um valor, o app mostra o **total**.

Se uma foto não for lida, use o botão de **girar** na miniatura e ajuste o ângulo. O app também tenta sozinho com a imagem deitada.

<table>
<tr>
<td><img src="docs/resultados.png" alt="Resultados com boleto, NF-e e convênio"></td>
<td><img src="docs/tema-escuro.png" alt="Tema escuro"></td>
</tr>
</table>

## Privacidade

- Imagens, PDFs e textos são lidos **no seu navegador** e não são enviados a nenhum servidor.
- Os leitores de PDF (PDF.js), de código de barras (ZXing) e de números em foto (Tesseract) estão **incluídos no projeto**, em versões fixas. Nenhum código é baixado de outros sites, e o navegador bloqueia qualquer envio de dados para fora.
- O histórico fica apenas no seu navegador (`localStorage`).

## Regras usadas

- **Vencimento:** fator de vencimento FEBRABAN, que recomeçou em 1000 no dia 22/02/2025. O app escolhe a data mais próxima de hoje entre as duas contagens. Mesmo assim, confira com a data impressa, porque alguns bancos fogem da regra.
- **Convênio:** o 3º dígito define o cálculo de verificação (6 ou 7 usam módulo 10; 8 ou 9 usam módulo 11) e se o valor está em reais.
- **Chave de acesso:** dígito verificador módulo 11 e modelos 55, 65, 57, 67, 58, 59, 62 e 66.
- **CNPJ alfanumérico:** regra oficial da Receita Federal (valor ASCII − 48).

## Estrutura

```
index.html              Página do aplicativo
assets/js/codes.js      Motor de reconhecimento e validação (sem interface, testável)
assets/js/app.js        Interface: arquivos, PDF, código de barras, OCR, cartões, histórico
assets/css/app.css      Estilos (claro/escuro, responsivo)
assets/img/             Logotipo HAlexandre e ícones do app
vendor/pdfjs/           PDF.js 6.2 (Apache 2.0)
manifest.webmanifest    Instalação como aplicativo
sw.js                   Cache dos arquivos do app (não guarda imagens nem códigos)
```

## Créditos

Desenvolvido por **HAlexandre**. [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0), [ZXing](https://github.com/zxing-js/library) (Apache 2.0), [Tesseract.js](https://tesseract.projectnaptha.com/) (Apache 2.0) e ícones [Font Awesome Free](https://fontawesome.com) (CC BY 4.0).
