/**
 * Canale 2 della diagnostica: monkey-patch di ExceptionsManager.
 *
 * Sta in un file `.native.js` perché il deep import da `react-native` è
 * deprecato (e inutile) sul web: la variante `.web.js` è un no-op, così
 * Metro non lo include nel bundle web.
 */
export function installExceptionsManagerHook(showError) {
  try {
    const EM = require("react-native/Libraries/Core/ExceptionsManager").default;
    const origHandle = EM.handleException;
    EM.handleException = function (e, isFatal) {
      if (isFatal) {
        showError("handleException", e);
        return; // NON propagare al nativo: niente reportFatal → niente crash
      }
      return origHandle.apply(this, arguments);
    };
  } catch {}
}
