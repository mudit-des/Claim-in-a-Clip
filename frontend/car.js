/* The picture of the customer's own car: the owner's Swift photo for a Swift; otherwise a sedan, hatchback or SUV drawing picked from the model
   (owner, 8 Dec 2026: "use the relevant car image"). Unknown models get the sedan. */
(function () {
  const SEDAN = /dzire|\bcity\b|amaze|verna|\baura\b|ciaz|tigor|slavia|virtus|etios|octavia|camry|sedan|superb|elantra|corolla|civic/i;
  const SUV = /creta|venue|nexon|\bxuv|scorpio|\bthar\b|seltos|sonet|harrier|safari|fortuner|brezza|punch|hector|astor|kushaq|taigun|magnite|kiger|exter|fronx|hyryder|elevate|bolero|alcazar|tucson|innova|ertiga|carens|xl6|grand vitara|jimny|syros|curvv|kylaq|taisor|\bsuv\b|q3|q5|x1|gla/i;
  const HATCH = /swift|baleno|\bi10\b|\bi20\b|tiago|altroz|\balto\b|wagon|kwid|celerio|glanza|\bpolo\b|ignis|s-?presso|santro|\bjazz\b|comet|hatch/i;
  window.CIC_carImg = function (model) {
    const m = String(model || '');
    if (/swift/i.test(m)) return 'assets/car-swift.png';   // the owner's photo of the Swift (8 Dec 2026)
    const body = SEDAN.test(m) ? 'sedan' : SUV.test(m) ? 'suv' : HATCH.test(m) ? 'hatch' : 'sedan';
    return 'assets/car-' + body + '.svg';
  };
})();
