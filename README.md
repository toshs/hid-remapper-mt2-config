# トラックボール設定（HID Remapper MT2 版）

改造版の [HID Remapper](https://github.com/jfedor2/hid-remapper) ファームウェア用の設定ページです。このファームウェアは Apple Magic Trackpad 2 として振る舞うので、トラックボールでも macOS 標準のスクロールの慣性、ピンチ、スマートズームが使えます。

- ページ: https://toshs.github.io/hid-remapper-mt2-config/
- デモ（機器なしで画面を試す）: https://toshs.github.io/hid-remapper-mt2-config/?demo

WebHID を使うため、パソコンの Chrome か Edge（または Android の Chrome）で開いてください。

外部のサイトからは何も読み込みません（Content-Security-Policy で禁止しています）。設定はブラウザから USB の HID で機器へ直接送られ、ほかのどこにも送信されません。

このリポジトリは公開用のコピーで、自動で組み立てています。ここで直接変更しても、次の更新で上書きされます。

## ライセンス

MIT（[LICENSE](LICENSE)）。機器との通信の形式は、HID Remapper の設定ツールに合わせています（HID Remapper: MIT License, Copyright (c) 2023 Jacek Fedorynski）。
