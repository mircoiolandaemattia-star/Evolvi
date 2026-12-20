import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Larghezza minima (px) per passare al layout "wide": sotto è la colonna
 * compatta del telefono, sopra le schermate tab passano a due colonne e i
 * contenitori si centrano con una larghezza massima (desktop, tablet
 * orizzontale e finestre del browser).
 */
export const WIDE_BREAKPOINT = 768;

/**
 * Altezza della tab bar custom (variante "materiale" di app/(tabs)/_layout),
 * al netto degli inset gestiti. Serve per calcolare il padding sotto
 * l'ultimo elemento degli scroll che devono passare sopra la barra
 * (es. la sessione di allenamento attivo).
 */
export const TAB_BAR_HEIGHT = 54;

/**
 * Padding inferiore per lo scroll delle schermate dentro le tab.
 *
 * Su iOS le NativeTabs usano la barra nativa (Liquid Glass), traslucida:
 * la scena continua sotto la barra e senza riserva l'ultimo elemento —
 * spesso un pulsante in fondo a Dieta, Progressi o Profilo — finisce
 * coperto. Riserviamo altezza barra + safe area + 8px di respiro; gli
 * trigger hanno `disableAutomaticContentInsets` per evitare che iOS aggiunga
 * un ulteriore inset (spazio doppio). Su Android/web la scena termina gia'
 * sopra la tab bar: resta solo il padding base `pt-6` (24px).
 */
export function useTabScrollBottomPadding(base = 24): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === "ios"
    ? TAB_BAR_HEIGHT + Math.max(insets.bottom, 0) + 8
    : base;
}

/**
 * Classi per il contenuto di una schermata "a piena pagina" (es. la
 * sessione di allenamento attivo): colonna centrata con larghezza massima
 * su desktop. Sul telefono non ha effetto (max-w-3xl è più largo dello
 * schermo) quindi si può applicare sempre, senza breakpoint.
 */
export const CENTERED_CONTENT = "mx-auto w-full max-w-3xl";

/**
 * true quando la finestra è abbastanza larga per il layout wide.
 *
 * Hook condiviso: prima il breakpoint era duplicato in ogni schermata e
 * modale (con anche valori inline), rischiando derives diverse fra loro.
 */
export function useIsWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}
