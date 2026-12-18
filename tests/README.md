# Tests de reglas de Firestore

Requiere Java 11+ y Node 18+.

```bash
npm i -D firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10 --legacy-peer-deps
npx firebase emulators:exec --only firestore --project firmaexpress-pro "node tests/reglas.test.js"
```

Cubre: alta y partes del PDF, lecturas públicas solo en Pendiente, que la empresa no pueda tocar
un documento firmado ni cambiar el PDF/hash, firma pública (1 y 2 firmantes), verificaciones
públicas creadas en el mismo batch y compatibilidad con documentos viejos (`pdfBase64` directo).
