// Entry point: solo expo-router. La diagnostica degli errori fatali è
// importata da `app/_layout.tsx`: tenerla qui (anche con import statici)
// alterava gli ID dei moduli delle rotte async su web, che fallivano con
// "Requiring unknown module".

import "expo-router/entry";
