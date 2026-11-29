# Señas en Vivo

App móvil para **Lengua de Señas Mexicana (LSM)** en tiempo real, en las dos direcciones:

- **Señas a texto:** la cámara lee tus manos y escribe lo que señas (letras del abecedario y palabras). Puede leerlo en voz alta.
- **Texto a señas:** escribes o dictas una frase y unas manos animadas la reproducen: las palabras que grabaste se muestran completas y lo demás se deletrea.
- **Entrenar:** tú grabas las señas. La app aprende de tus grabaciones; no trae señas inventadas.

Todo se procesa en el teléfono. El video no sale del dispositivo.

---

## 1. Tenerla en tu teléfono (sin instalar nada en tu computadora)

GitHub compila el APK y publica una versión web de prueba por ti.

1. Crea una cuenta en [github.com](https://github.com) si no tienes.
2. Crea un repositorio nuevo (por ejemplo `senas-en-vivo`).
3. Sube **todo el contenido** de esta carpeta, incluida la carpeta oculta `.github`. En la página del repositorio: *Add file → Upload files* y arrastra los archivos y carpetas.
4. Activa la página web: *Settings → Pages → Source: GitHub Actions*.
5. Ve a la pestaña *Actions*, abre **Compilar Señas en Vivo** y pulsa *Run workflow* (también corre solo cada vez que subes cambios a `main`). Tarda unos 6 a 8 minutos.
6. Cuando termine:
   - **APK:** en esa ejecución, sección *Artifacts*, descarga `senas-en-vivo-apk`. Es un .zip con `app-debug.apk`. Pásalo a tu Android e instálalo (te pedirá permitir apps de origen desconocido).
   - **Versión web:** `https://TU-USUARIO.github.io/senas-en-vivo/`. Ábrela en Chrome del celular; funciona igual que la app y la puedes agregar a la pantalla de inicio.

## 2. Compilar con Android Studio (opcional)

Necesitas Node.js 20 y Android Studio.

```bash
npm install --legacy-peer-deps
npm run assets          # copia MediaPipe y descarga el modelo de manos a www/
npm run android:add     # crea la carpeta android/ con permisos de cámara y micrófono
npm run android:sync
npm run android:open    # abre Android Studio; pulsa ▶ con tu teléfono conectado
```

Para probar en la computadora con la webcam: `npm run serve` y abre `http://localhost:8080` en Chrome.

## 3. Cómo entrenarla bien

- Empieza por el **abecedario**: 3 muestras por letra. Las letras con círculo dorado (J, K, LL, Ñ, Q, RR, X, Z) llevan movimiento.
- **Mano quieta:** forma la seña, toca *Grabar muestra* y mantenla un segundo.
- **Con movimiento:** toca *Grabar muestra*, espera la cuenta 3-2-1 y haz la seña completa. La grabación termina sola cuando tu mano se detiene.
- Buena luz, fondo liso y la mano completa dentro del cuadro.
- Varía un poco la posición entre muestras para que reconozca mejor.
- Si la app avisa que una seña se parece mucho a otra, marca más la diferencia.
- Para letras dobles al deletrear, mueve un poco la mano entre una y otra. Para separar palabras, baja la mano un segundo.
- Guíate con un diccionario de LSM y, si puedes, pide a una persona sorda o intérprete que revise tus señas.
- En *Ajustes* puedes cambiar la tolerancia y guardar un **respaldo** de tus señas para pasarlas a otro teléfono.

## 4. Cómo funciona

| Pieza | Qué hace |
|---|---|
| MediaPipe Hand Landmarker | Detecta 21 puntos por mano, hasta dos manos, en cada cuadro de la cámara. |
| `www/core.js` | Normaliza los puntos (posición y tamaño de la mano), detecta cuándo la mano se mueve o se queda quieta y clasifica: vecinos más cercanos para señas quietas y DTW (comparación de trayectorias) para señas con movimiento. |
| `www/app.js` | Interfaz, cámara, grabación, voz y animación de las manos. |
| Capacitor | Empaqueta la página como app de Android con acceso a cámara, micrófono y voz nativa. |
| `.github/workflows/build.yml` | Compila el APK y publica la versión web. |

## 5. Límites de esta primera versión

- Reconoce **las señas que tú grabes**, con tu forma de señar. Para que la reconozca otra persona, esa persona debe grabar sus propias muestras o compartir un respaldo.
- No lee expresiones faciales ni el cuerpo, que en LSM también dan significado.
- La traducción es palabra por palabra: no convierte la gramática de la LSM al español ni al revés.
- Solo Android. Para iPhone se necesita una Mac con Xcode (`npx cap add ios`).

## Ideas para seguir

- Juntar grabaciones de varias personas y entrenar un modelo propio (TensorFlow.js) para que funcione sin entrenar cada teléfono.
- Agregar seguimiento de cara y hombros (MediaPipe Holistic) para señas que dependen de la ubicación.
- Una biblioteca compartida de señas validada por la comunidad sorda.
