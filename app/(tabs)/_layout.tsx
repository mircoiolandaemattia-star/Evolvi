import { Platform, StyleSheet, type ColorValue } from "react-native";
import { useEffect, useRef } from "react";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  Easing,
} from "react-native-reanimated";
import {
  Dumbbell,
  Home,
  TrendingUp,
  User,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import { useReduceMotionSetting } from "@/lib/motionSettings";
import { TAB_BAR_HEIGHT } from "@/lib/layout";

/**
 * Tab bar per piattaforma:
 * - iOS (26+): Liquid Glass nativa (NativeTabs, SF Symbols) — funziona bene.
 * - Android:   barra classica del web (variante 'uikit' della BottomTabBar
 *              di expo-router): icona Lucide + etichetta, tinta arancione
 *              attiva / grigia inattiva. Sostituisce i tab nativi perché le
 *              icone Material di NativeTabs non si vedono sulla tab attiva
 *              (StateListDrawable di react-native-screens non renderizza lo
 *              stato selezionato).
 * - Web:       stessa barra classica del Design System (tema scuro).
 *
 * NB: la variante 'material' del fork è disponibile solo con
 * `tabBarPosition` 'left'/'right' (layout verticali): per una barra in basso
 * si usa la 'uikit' classica. Niente componente `tabBar` custom: il fork lo
 * invoca come render-prop con chiamata di funzione diretta → "Invalid hook
 * call" con componenti React (testato anche via wrapper).
 *
 * Tinta selezione: arancione energia del design system.
 */
export default function TabsLayout() {
  if (Platform.OS === "ios") {
    return <NativeTabsLayout />;
  }
  return <MaterialTabs />;
}

/** Sfondo scuro forzato a tutti i livelli nativi dei tab (iOS). */
const NATIVE_TABS_BG = { backgroundColor: "#0F172A" };

/** Colori del design system Evolvi (dark-only). */
const BAR_BG = "#0F172A";
const BAR_BORDER = "#1E293B";
const TAB_ACTIVE = "#F97316";
const TAB_INACTIVE = "#94A3B8";
const ICON_STROKE = 2.2;

/**
 * Altezza della barra in pixel **al netto degli inset** (la variante
 * 'uikit' del fork usa 49px fissi).
 *
 * Il contenitore di ogni tab è un flex-column di 39px utili (49 − padding
 * 5+5), mentre servono 52: icona 28 + etichetta 14 + padding 10.
 * Flexbox restringeva quindi l'etichetta da 14px a 10px e, con
 * `numberOfLines={1}` (overflow hidden), la parte inferiore del testo
 * veniva tagliata. Con 54px c'è aria sufficiente; gli inset inferiori
 * vanno sommati perché il fork li sottrae dall'altezza dichiarata.
 *
 * L'altezza è la costante condivisa `TAB_BAR_HEIGHT` (lib/layout): anche la
 * sessione di allenamento attivo ne ha bisogno per far salire il pulsante
 * "Termina" sopra la barra.
 */

type TabIconProps = { focused: boolean; color: ColorValue; size: number };

/**
 * Render prop `tabBarIcon` a identità stabile (definita a livello di modulo).
 *
 * L'icona fa un piccolo "pop" (rimpicciolisce e torna su con uno spring)
 * quando la tab diventa attiva: dà conferma tattile del cambio, visibile
 * **ogni** volta che si tocca la tab. Rispetta il "riduci movimento".
 */
const renderTabIcon = (Icon: LucideIcon) => {
  /** Componente con nome: `react/display-name` lo riconosce nei devtools. */
  function TabIcon({ color, size, focused }: TabIconProps) {
    const systemReduced = useReducedMotion();
    const appReduced = useReduceMotionSetting();
    const motionOff = systemReduced || appReduced;

    // Valore iniziale coerente con lo stato corrente: così l'icona non
    // parte grande e non "scatta" al primo render.
    const scale = useSharedValue(focused ? 1 : 0.92);
    const bump = useSharedValue(1);
    const firstRun = useRef(true);

    useEffect(() => {
      // Il primo effetto (mount) non fa il "pop": serve solo ad allineare
      // lo stato senza rimbalzo. Il pop scatta sui cambi di selezione.
      if (motionOff) {
        scale.value = focused ? 1 : 0.92;
        bump.value = 1;
        firstRun.current = false;
        return;
      }
      scale.value = withSpring(focused ? 1 : 0.92, { damping: 14, stiffness: 220 });
      if (firstRun.current) {
        firstRun.current = false;
      } else if (focused) {
        bump.value = 0.82;
        bump.value = withSpring(1, { damping: 11, stiffness: 260 });
      } else {
        bump.value = withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) });
      }
    }, [focused, motionOff, scale, bump]);

    const style = useAnimatedStyle(() => ({
      transform: [{ scale: scale.value * bump.value }],
    }));

    return (
      <Animated.View style={style}>
        <Icon size={size} color={color as string} strokeWidth={ICON_STROKE} />
      </Animated.View>
    );
  }
  return TabIcon;
};

/**
 * Barra JS classica del web (Android + Web), tutta via opzioni supportate
 * della BottomTabBar del fork (variante 'uikit' di default): icona + 
 * etichetta, tint arancione attiva / grigia inattiva, barra scura con
 * hairline superiore, safe area gestita dal fork.
 */
function MaterialTabs() {
  // Gli inset inferiori (gesture bar Android, 0 su web) vengono sottratti
  // dall'altezza dichiarata: vanno sommati per non tagliare le etichette.
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: BAR_BG },
        tabBarActiveTintColor: TAB_ACTIVE,
        tabBarInactiveTintColor: TAB_INACTIVE,
        tabBarStyle: {
          backgroundColor: BAR_BG,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: BAR_BORDER,
          height: TAB_BAR_HEIGHT + Math.max(insets.bottom, 0),
        },
        tabBarLabelStyle: { fontFamily: "Inter_600SemiBold", fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{ title: "Home", tabBarIcon: renderTabIcon(Home) }}
      />
      <Tabs.Screen
        name="scheda"
        options={{ title: "Scheda", tabBarIcon: renderTabIcon(Dumbbell) }}
      />
      <Tabs.Screen
        name="dieta"
        options={{ title: "Dieta", tabBarIcon: renderTabIcon(UtensilsCrossed) }}
      />
      <Tabs.Screen
        name="progressi"
        options={{ title: "Progressi", tabBarIcon: renderTabIcon(TrendingUp) }}
      />
      <Tabs.Screen
        name="profilo"
        options={{ title: "Profilo", tabBarIcon: renderTabIcon(User) }}
      />
    </Tabs>
  );
}

/** Tab bar nativa per iOS (Liquid Glass). */
function NativeTabsLayout() {
  return (
    <NativeTabs
      tintColor="#F97316"
      iconColor={{ default: "#64748B", selected: "#F97316" }}
      labelStyle={{ fontSize: 12 }}
      // Il container nativo usa per default lo sfondo di sistema (bianco in
      // modalità chiara): lo forziamo al colore del tema per non vedere
      // bianco dietro la tab bar Liquid Glass.
      unstable_nativeProps={{ nativeContainerStyle: NATIVE_TABS_BG }}
    >
      <NativeTabs.Trigger name="home" contentStyle={NATIVE_TABS_BG} disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon
          sf={{ default: "house", selected: "house.fill" }}
        />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="scheda" contentStyle={NATIVE_TABS_BG} disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon
          sf={{ default: "dumbbell", selected: "dumbbell.fill" }}
        />
        <NativeTabs.Trigger.Label>Scheda</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="dieta" contentStyle={NATIVE_TABS_BG} disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="fork.knife" />
        <NativeTabs.Trigger.Label>Dieta</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="progressi" contentStyle={NATIVE_TABS_BG} disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" />
        <NativeTabs.Trigger.Label>Progressi</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profilo" contentStyle={NATIVE_TABS_BG} disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon
          sf={{ default: "person", selected: "person.fill" }}
        />
        <NativeTabs.Trigger.Label>Profilo</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}