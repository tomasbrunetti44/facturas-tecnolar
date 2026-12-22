# Facturas a Tecnolar

Web para pasar facturas de proveedores (foto o PDF) al Excel .xls que acepta el Importador de Datos de Tecnolar.

## Usarla en esta compu

```
cd ~/Desktop/facturas-tecnolar
npm install        # solo la primera vez
npm run dev
```

Abrí http://localhost:3000

La clave de Anthropic va en `.env.local` (ANTHROPIC_API_KEY). Ver `.env.example`.

## Cómo funciona

1. Subís las fotos o el PDF de la factura.
2. Claude lee la factura y copia los números tal cual (lib/extraer.ts).
3. El programa controla cada fila y los totales (lib/control.ts) y calcula las columnas para Tecnolar (lib/calculos.ts). El modelo nunca hace cuentas.
4. Pregunta de a una lo que falta: proveedor, si los precios tienen IVA, unidades por caja, filas que no cierran.
5. Revisás y bajás el .xls (Excel 97-2003, hoja "Hoja1": CODARTPROV, DESCRIPCION, PRECIOCOSTO, B1, TASAIVA, IMP INT, UXB).

Lo que se contesta de cada proveedor queda guardado en `data/` para no volver a preguntarlo.

## Comandos

- `npm test`: pruebas de cálculos y controles con las dos facturas reales (Coca-Cola y FAC.PRES).
- `npm run probar-factura samples/archivo.pdf`: lee una factura desde la terminal y muestra el control.
- `npm run xls:prueba`: genera la factura de Coca-Cola en .xls de dos formas (SheetJS y LibreOffice) en samples/prueba-xls/.

## Pendiente

- Probar en Tecnolar los dos .xls de samples/prueba-xls/. Si el de SheetJS (A) funciona, la web se puede subir a internet (Vercel) cambiando lib/datos.ts por Supabase. Si solo funciona el de LibreOffice (B), poner XLS_GENERADOR=libreoffice y hostear con Docker + LibreOffice.
- Para dejarla en internet: APP_PASSWORD en .env (la web pide contraseña).
