# Request Modifier (Chrome Extension)

リクエスト送信時に以下を行う Chrome Extension です。

- Query Parameter の置換 / 追加 / 削除
- Request Header の置換 / 削除
- ルールは拡張機能設定として `chrome.storage.sync` に保存

## セットアップ

1. `chrome://extensions` を開く
2. 右上の「デベロッパーモード」を ON
3. 「パッケージ化されていない拡張機能を読み込む」でこのフォルダを選択
4. 「詳細」→「拡張機能のオプション」からルールを設定

## ルール項目

- **種類**: `query` または `header`
- **操作**: `set` (置換/追加) または `remove` (削除)
- **名前**: パラメータ名 / ヘッダー名（query削除時は `,` 区切りで複数指定可）
- **値**: `set` 時に使用
- **URLフィルタ**: Declarative Net Request の `urlFilter` 形式（必須。条件一致時のみ介入）
- **優先度**: 数値が大きいほど優先
- **有効/無効**: 一時的な切り替え

## 実装メモ

- Manifest V3 + `declarativeNetRequest` を利用
- 設定変更時に background service worker が dynamic rules を再生成

> 注: URLフィルタ未指定のルールは適用されません。

- query の `remove` では、例として `utm_source,utm_medium,gclid` のように指定すると複数パラメータをまとめて削除できます。

## コンフリクト解決ポリシー

- 同じ対象（`type + urlFilter + name`）に対するルールが複数ある場合は、`priority` が高いルールを採用します。
- `priority` が同じ場合は、後から追加されたルールを採用します。
- query の `remove` は内部で対象パラメータごとに展開して競合解決した後、同一条件ごとにまとめて `removeParams` として適用します。
