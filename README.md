# お題くじ
- 参加者用: `/`  / 抽選用: `/host.html`
- Netlify: GitHubリポジトリを接続してデプロイ。環境変数 `HOST_KEY`（半角英数字の長い文字列）を設定して再デプロイ。
- 事前確認制にする: `netlify/functions/api.mjs` の `REQUIRE_APPROVAL` を `true`
