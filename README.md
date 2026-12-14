# 論文陪讀・雲端版（paper-companion-cloud）

在 iPad、iPhone、Mac 上讀 PDF 論文，選一段文字就能請 Claude 用**整篇論文**當背景，以繁體中文解釋。螢光筆、Apple Pencil 手寫、文字框、便利貼會即時同步到每台裝置；裝在 Mac 上時，還會把每篇論文連同筆記放進一個資料夾，用 Adobe 打開可以繼續改，改完再同步回來。

這是一個 [Claude artifact](https://support.claude.com/en/articles/18516354-install-an-artifact-as-an-app)：它在 Claude 裡執行，資料存在你自己的 Claude 帳號，呼叫 Claude 也用你自己的額度。**不能**放在 GitHub Pages 或一般網站上執行。

只在 Mac 上用、想讓筆記直接寫進電腦裡原本的 PDF，請看姊妹專案 [paper-companion-local（本地版）](https://github.com/s90311a2001/paper-companion-local)。

[English below](#english)

| Mac 書櫃與 Adobe 同步資料夾 | iPad 閱讀 | iPhone |
|---|---|---|
| ![Mac](docs/home-mac.png) | ![iPad](docs/reader-ipad.png) | ![iPhone](docs/iphone.png) |

## 雲端版和本地版怎麼選

| | 雲端版（這個） | 本地版 |
|---|---|---|
| 裝置 | iPad、iPhone、Mac、瀏覽器 | 只有 Mac（安裝成 App） |
| PDF 放在哪 | 上傳到你的 Claude 帳號（每份 ≤ 32 MB，共 1 GB） | 你電腦裡原本的位置 |
| 筆記存在哪 | 雲端，各裝置即時同步；Mac 可另外放一份給 Adobe 用 | 直接寫進原本的 PDF |
| 和 Adobe 一起用 | 透過 Mac 上的同步資料夾 | 同一個檔案，兩邊都能改 |
| Claude 對話、導讀卡 | 存在 Claude 帳號 | 存在 Claude 帳號 |

兩個版本的資料不互通。

## 功能

- **問 Claude**：解釋這段、翻譯成中文、拆解長句、名詞解釋、這段在全文的角色、前後呼應、批判性閱讀、框選圖表提問、考考我。回答裡的〔p.12〕可以點，直接跳到那一頁。
- **中文論文也適用**：短詞會變成「查詞」，段落會變成「白話改寫」和中文版的「拆解長句」。
- **導讀卡**：第一次打開時整理研究問題、方法、章節地圖、關鍵術語。
- **長文件模式**：整本書或博論會先做每頁重點，之後提問時送重點加上最相關的幾頁全文。
- **筆記**：螢光筆、底線、畫筆（支援 Apple Pencil 壓力）、文字框、便利貼、橡皮擦、復原／重做。
- **多裝置同步**：同一個書櫃，筆記幾秒內出現在其他裝置；離線時先存著，連上網路再同步。
- **Adobe 同步資料夾（Mac App）**：每篇論文存成帶標準 PDF 註解的檔案；在 Adobe 新增、修改、刪除筆記並存檔後，會帶回雲端。
- **下載**：含筆記的 PDF 或原始 PDF。上傳的原檔在雲端一直保持原樣。

## 安裝（每個人裝自己的一份）

每個人都要從這個 repo 發布**自己的** artifact。這樣資料、空間、額度都在自己帳號，作者之後更新也不會影響你。

### 最簡單：把連結丟給你的 Claude

在Claude（電腦、iPad、iPhone 都可以）開一個新對話，貼上：

> 幫我安裝這個：https://github.com/s90311a2001/paper-companion-cloud

Claude 會照著下面「給 Claude 的安裝步驟」把它發布成你自己的一份，完成後給你連結。之後：打開 Claude 給的連結就能用。iPad、iPhone 上用 Claude App 登入同一個帳號，打開同一個 artifact。Mac 可以再「安裝為 App」，在首頁右邊開啟「Adobe 同步資料夾」。

### 如果你的 Claude 打不開 GitHub

有些帳號或設定下，Claude 沒辦法直接下載 GitHub 上的檔案。這時候：

1. 在這個頁面按綠色的「Code」→「Download ZIP」，解壓縮。
2. 在新對話裡把 `app/` 資料夾裡的 **7 個檔案**全部附上（`cmaps.json` 約 1.5 MB，是顯示中日韓文 PDF 用的，也要附），再貼上：「請照 https://github.com/s90311a2001/paper-companion-cloud 的 README 裡『給 Claude 的安裝步驟』，用我附上的檔案幫我安裝。」

### 給 Claude 的安裝步驟（For Claude: how to install）

使用者請你安裝這個專案時，請照這些步驟做：

1. 取得 `app/` 資料夾的 7 個檔案：`index.html`、`app.js`、`pdfann.js`、`pdf.min.js`、`pdf.worker.min.js`、`pdf-lib.min.js`、`cmaps.json`。可以 `git clone --depth 1 https://github.com/s90311a2001/paper-companion-cloud`，或用使用者附上的檔案。
2. 把這 7 個檔案**原封不動**發布成一個**新的** artifact：標題「論文陪讀 雲端版」，`index.html` 是首頁，其他檔案用原本的檔名放在同一層。不要修改、壓縮或重寫任何檔案。
3. 發布之後宣告這些 capabilities：`{"db": {}, "user": {}, "sample": {"images": true}, "assets": {}, "desktop": {}, "ui": {"claims": "all"}, "downloads": {}}`
4. 把 artifact 的連結給使用者。

Steps for Claude: get the 7 files in `app/` (clone the repo or use the files the user attached), publish them unchanged as a new multi-file artifact titled "論文陪讀 雲端版" with `index.html` as the entry page, then declare the capabilities above, and give the user the link. If you cannot reach GitHub, ask the user to download the ZIP and attach the 7 files.

### 更新到新版

到這個 repo 下載新版，在**同一個 artifact 的對話**裡附上新檔案，請 Claude「用這些檔案發布成這個 artifact 的新版本，capabilities 不變」。書櫃、筆記、對話都會保留。

## 使用限制

- 每份 PDF 最大 32 MB；每個 artifact 的 PDF 空間共 1 GB，筆記與對話的資料庫共 100 MB（約 25,000 筆文件）。
- 有密碼保護的 PDF 不能開。有權限保護（加密）的 PDF 可以開也能畫筆記，但下載的檔案和 Adobe 資料夾裡的檔案不會帶筆記。
- 掃描版 PDF 抽不出文字，Claude 讀不到全文；可以用「框選」把某一塊拍給 Claude 看。
- 每次提問都會把整篇論文送給 Claude（中文大約四、五十頁），會用到帳號額度；Opus 用得最多。
- Adobe 資料夾的同步只在 Mac App 開著時運作（可以在背景）。同一篇不要一邊在 iPad 畫、一邊在 Adobe 開著改。

## 運作方式（給想改程式的人）

| 檔案 | 內容 |
|---|---|
| `app/index.html` | 介面與樣式；`claude-artifacts-manifest` 宣告 Mac App 需要 `full-access` 權限 |
| `app/app.js` | 主程式：書櫃、上傳、閱讀器、筆記工具、雲端同步、Adobe 資料夾、Claude 功能 |
| `app/pdfann.js` | 用 pdf-lib 讀寫標準 PDF 註解（Highlight、Underline、Ink、FreeText、Text） |

- **PDF 本體**：存成 artifact asset，用 SHA-256 避免重複上傳；每台裝置保留最近 30 篇的本機快取。
- **筆記**：每頁一份文件 `data/users/<uid>/<paper>/ann/p0003 = { items: { <id>: {...} } }`，用 `update` 合併寫入，刪除留下 `{del: true}` 墓碑；每筆帶 `ts`，以最新的為準；透過 `onSnapshot` 即時接收。
- **Adobe 資料夾**：資料夾裡的 `.paperreader-sync.json` 記錄上次寫出時每筆註解的簽章。檔案被外部改過時，用三方比對找出新增、修改、刪除；之後的寫入以資料夾裡的檔案為底，Adobe 畫的圖形、圖章等不會被清掉。

## 授權

本專案自己的程式碼採用 [MIT License](LICENSE)。內附的 PDF.js、Adobe CMap、pdf-lib 等第三方檔案依各自授權發布，見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

本專案不是 Anthropic 的官方產品。

---

<a id="english"></a>
## English

**paper-companion-cloud** is a PDF reader for academic papers that runs as a Claude artifact on iPad (with Apple Pencil), iPhone and Mac. Select a passage and Claude explains it in Traditional Chinese with the whole paper as context. Highlights, handwriting, text boxes and sticky notes sync live across devices. Installed as a Mac app, it also keeps a copy of every paper, with its notes written in as standard PDF annotations, in a folder you can open in Adobe Acrobat; edits saved there come back to the cloud. For a Mac-only version that writes notes straight into your original PDF files, see the sister project [paper-companion-local](https://github.com/s90311a2001/paper-companion-local).

It only runs inside Claude (it relies on Claude's artifact runtime for storage, uploads and model calls), so it cannot be hosted on GitHub Pages.

**Install your own copy:** paste this repo's link into a new Claude chat and say "install this for me" (Claude follows the steps in the section "給 Claude 的安裝步驟"). If your Claude cannot reach GitHub, download the ZIP, attach the 7 files in `app/`, and ask Claude to publish them unchanged as a new artifact with `index.html` as the entry page, then declare the capabilities `{"db": {}, "user": {}, "sample": {"images": true}, "assets": {}, "desktop": {}, "ui": {"claims": "all"}, "downloads": {}}`. On a Mac, open it in the Claude desktop app and choose "Install as app" to enable the Adobe folder. Your data, storage and usage stay in your own account, and updates to this repo never reach your copy unless you publish them yourself.

The project's own code is MIT-licensed; bundled third-party files keep their licenses (see `THIRD_PARTY_NOTICES.md`). Not an official Anthropic product.
