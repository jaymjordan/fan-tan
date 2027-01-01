import {
  choose,
  clue,
  dest,
  endDay,
  flag,
  fx,
  giveOutfit,
  givePoster,
  go,
  hang,
  hearts,
  ifDay,
  ifJittery,
  ifMoney,
  ifOutfit,
  ifPoster,
  journal,
  objective,
  onDay,
  onDest,
  ride,
  say,
  stat,
  unless,
  wear,
  when,
} from "./actions"
import { CLUES, finalReveal, tuning } from "./config"
import { ROOMS } from "./maps"
import type { Action } from "./types"

/**
 * DIALOGUE LIVES HERE.
 * Actions run in order. A choose waits; anything AFTER the choose runs no matter
 * which option was picked, so put option-specific effects inside the option.
 * {{name}} and {{dog}} are filled in when the line plays.
 * onDay runs exactly one day. when / unless check flags (quest ids look like d1.lesson).
 */

const sleepChoice = (quest: string): Action =>
  choose(null, [
    ["Sleep", [objective(quest, "sleep"), endDay()]],
    ["Not yet", [say("You sit on the edge of the bed. The room can wait a minute.")]],
  ])

export const SCRIPTS: Record<string, Action[]> = {
  apt_dog: [
    ifDay(20, [
      unless("d20.pink", [say("{{dog}} is waiting until the last poster is up.")], [
        unless("d20.dog", [
          say("{{dog}} studies the wall, then looks back at you like the arrangement was obvious all along."),
          hearts(), stat({ mood: 7 }), objective("d20", "dog"),
        ], [say("{{dog}} has finished inspecting the room and is ready to rest.")]),
      ]),
    ], [
      say("{{dog}} does a full-body wag that starts at the ears."),
      choose(null, [
        ["Say good morning", [
          stat({ mood: 10 }), hearts(), ifDay(1, [objective("d1s", "pet")]),
          say("{{dog}} leans, whole weight, whole trust, into your hand."),
        ]],
        ["In a minute", [say("{{dog}} accepts the delay, formally, and sits on your foot anyway.")]],
      ]),
    ]),
  ],

  apt_door: [
    ifDay(1, [objective("d1", "leave")]),
    ifDay(2, [flag("d2.out")]),
    ifDay(3, [flag("d3.out")]),
    ifDay(4, [flag("d4.out")]),
    ifDay(5, [flag("d5.out")]),
    ifDay(6, [flag("d6.out")]),
    ifDay(7, [flag("d7.out")]),
    ifDay(8, [flag("d8.out")]),
    ifDay(9, [flag("d9.out")]),
    ifDay(10, [flag("d10.out")]),
    ifDay(11, [flag("d11.out")]),
    ifDay(12, [flag("d12.out")]),
    ifDay(13, [flag("d13.out")]),
    ifDay(14, [flag("d14.out")]),
    ifDay(15, [flag("d15.out")]),
    ifDay(16, [flag("d16.out")]),
    ifDay(17, [flag("d17.out")]),
    ifDay(18, [unless("d18.stairs", [
      say("Halfway down the stairwell, a line arrives before you can argue with it."),
      say(CLUES.lastline.text),
      objective("d18", "stairs"),
    ])]),
    ifDay(19, [flag("d19.out")]),
    ifDay(21, [flag("d21.out")]),
    ifDay(22, [flag("d22.out")]),
    ifDay(23, [flag("d23.out")]),
    ifDay(24, [flag("d24.out")]),
    unless(
      "leftHomeOnce",
      [
        say("The stairwell smells like rain and somebody's soup. Fan Tan is a thin bright crack. Dragon Alley is the other way, and just as narrow."),
        flag("leftHomeOnce"),
      ],
      [say("Back out. The lanterns are still doing their job.")],
    ),
    go(ROOMS.leaveHome),
  ],

  apt_bed: [
    onDay({
      1: [
        unless(
          "d1.clue",
          [say("The duvet is a trap. You have a voice lesson, and Dragon Alley is two minutes of shoulders.")],
          [
            say("Enough for one day. {{dog}} has already picked the warm side."),
            sleepChoice("d1"),
          ],
        ),
      ],
      2: [
        unless(
          "d2.library",
          [say("Claremont first. The library cart has your name on it in invisible ink.")],
          [
            unless(
              "d2.home",
              [say("You did the school part. Home still wants the bus ride logged, which is annoying and fair.")],
              [say("Shoes off. Brain quieter. {{dog}} takes the second shift."), sleepChoice("d2")],
            ),
          ],
        ),
      ],
      3: [
        unless(
          "d3.clue",
          [say("Rehearsal isn't finished with you. The bed can keep.")],
          [
            unless(
              "d3.home",
              [say("The note can wait in your pocket, but the day wants you actually home.")],
              [say("You leave the ghost light idea on, in your head. The real lamp in here is ordinary. Good."), sleepChoice("d3")],
            ),
          ],
        ),
      ],
      4: [
        unless("d4.mirror", [say("The studio mirror can wait until you're there. Ballet first.")], [
          unless("d4.home", [say("Home means the bus ride too. You can still hear the studio floor in your feet.")], [
            say("{{dog}} is already asleep with one eye open. You let the day land."),
            sleepChoice("d4"),
          ]),
        ]),
      ],
      5: [
        unless("d5.pretzel", [say("Mayfair is still out there. {{dog}} says this bed will keep.")], [
          unless("d5.home", [say("The mall afternoon isn't over until you make it home.")], [
            say("You describe the coat to {{dog}}. The response is a yawn with excellent timing."),
            sleepChoice("d5"),
          ]),
        ]),
      ],
      6: [
        unless("d6.light", [say("The count still needs a room. PACE first.")], [
          unless("d6.home", [say("The last bus ride is part of the day too.")], [
            say("You write eight little marks in the journal. {{dog}} puts a paw beside them."),
            sleepChoice("d6"),
          ]),
        ]),
      ],
      7: [
        unless("d7.window", [say("The rain can wait, but Uptown is where you meant to watch it.")], [
          unless("d7.home", [say("You still need the bus home.")], [
            say("Dry socks. Quiet room. {{dog}} watches you turn off the light."),
            sleepChoice("d7"),
          ]),
        ]),
      ],
      8: [
        unless("d8.lamp", [say("That scale hasn't finished its walk through Dragon Alley yet.")], [
          unless("d8.home", [say("A short walk home first.")], [
            say("You let the last note go instead of holding it. {{dog}} approves by falling asleep."),
            sleepChoice("d8"),
          ]),
        ]),
      ],
      9: [
        unless("d9.tag", [say("The long rack still has a story with your name on it.")], [
          unless("d9.home", [say("There's a bus ride left before this day can end.")], [
            say("You tell {{dog}} about the cardigan. The dog requests the bag instead."), sleepChoice("d9"),
          ]),
        ]),
      ],
      10: [
        unless("d10.program", [say("The assembly program is still folded in your pocket at Claremont.")], [
          unless("d10.home", [say("School is done. The bus home isn't.")], [
            say("You set the program on the desk. {{dog}} doesn't step on it, which is a gift."), sleepChoice("d10"),
          ]),
        ]),
      ],
      11: [
        unless("d11.gate", [say("Fan Tan's evening still has a little more to show you.")], [
          unless("d11.home", [say("One more walk back to the apartment.")], [
            say("You carry the sound of kitchens up the stairs. {{dog}} is all ears."), sleepChoice("d11"),
          ]),
        ]),
      ],
      12: [
        unless("d12.variation", [say("You and Ms. Pell still have a variation to work through.")], [
          unless("d12.home", [say("The bus ride home comes before rest.")], [
            say("You put your feet up. {{dog}} understands the assignment."), sleepChoice("d12"),
          ]),
        ]),
      ],
      13: [
        unless("d13.piano", [say("The four notes need one careful try at the academy piano.")], [
          unless("d13.home", [say("The notes are copied. The bus ride is still ahead.")], [
            say("The journal stays open to the four notes until {{dog}} noses it closed."), sleepChoice("d13"),
          ]),
        ]),
      ],
      14: [
        unless("d14.shelter", [say("The rain and Mayfair are still on today's route.")], [
          unless("d14.home", [say("The return bus is part of the trip.")], [
            say("Your sleeves are dry. {{dog}} makes sure the rest of you settles too."), sleepChoice("d14"),
          ]),
        ]),
      ],
      15: [
        unless("d15.alvarez", [say("The new page still needs a conversation at Claremont.")], [
          unless("d15.home", [say("The page is safe. The bus home is still part of today.")], [
            say("You flatten the bridge page in the journal. {{dog}} sleeps below the desk."), sleepChoice("d15"),
          ]),
        ]),
      ],
      16: [
        unless("d16.bench", [say("The Uptown window and bench are still in the afternoon ahead.")], [
          unless("d16.home", [say("You still need the return ride.")], [
            say("You hang up your own jacket. The shoulders fit. {{dog}} agrees."), sleepChoice("d16"),
          ]),
        ]),
      ],
      17: [
        unless("d17.light", [say("Sam's light is still waiting in the rehearsal room.")], [
          unless("d17.home", [say("The bus home is the last part of Sam's lecture.")], [
            say("One small lamp stays on in your head. The real room is dark and {{dog}} is beside you."), sleepChoice("d17"),
          ]),
        ]),
      ],
      18: [
        unless("d18.line", [say("The line is waiting at the desk, crossed out but still readable.")], [
          say("You leave the line in the journal. {{dog}} keeps the floor warm."), sleepChoice("d18"),
        ]),
      ],
      19: [
        unless("d19.piano", [say("The song still needs its honest try at the piano.")], [
          unless("d19.home", [say("Walk home from Dragon Alley before resting your voice.")], [
            say("You hum only what you know. {{dog}} stays asleep through the gaps."), sleepChoice("d19"),
          ]),
        ]),
      ],
      20: [
        unless("d20.dog", [say("The room isn't finished until {{dog}} has inspected it.")], [
          say("The three posters catch the last light. The room feels like yours."), sleepChoice("d20"),
        ]),
      ],
      21: [
        unless("d21.ren", [say("Ren still knows where the old costume rail came from.")], [
          unless("d21.home", [say("You still need the bus home.")], [
            say("The tag rests inside the journal. {{dog}} asks for a simpler story."), sleepChoice("d21"),
          ]),
        ]),
      ],
      22: [unless("d22.piano", [say("The final sixteen bars still need a try at PACE.")], [
        unless("d22.home", [say("Bring the page home before you rest.")], [say("You leave the page by the journal, ready for tomorrow."), sleepChoice("d22")]),
      ])],
      23: [unless("d23.light", [say("Dress rehearsal isn't finished until you check the work light.")], [
        unless("d23.home", [say("The bus home is still part of tonight.")], [say("You let the rehearsal go. Tomorrow is for singing."), sleepChoice("d23")]),
      ])],
      24: [unless("d24.song", [say("The room is waiting for the whole song.")], [
        unless("d24.home", [say("Bring the last line home first.")], [say("{{dog}} curls against you. The song can keep its light on."), sleepChoice("d24")]),
      ])],
    }),
  ],

  apt_window: [
    say("Fan Tan Alley is a slit of sky. A red lantern is already on, because Chinatown doesn't wait for you to be ready."),
  ],

  apt_desk: [
    say("Your laptop wears a sticker you drew: a little ghost with uneven eyes. It has the mood of the games you like and none of their actual faces. Next to it, a tiny dragon from a very long quest. Both of them are yours."),
    ifDay(18, [unless("d18.home", [say("The notebook has not come back from the stairwell yet.")], [
      unless("d18.line", [
        say("You cross out the last line. The pencil mark is thin enough to read through, so you copy it underneath."),
        clue("lastline"),
        objective("d18", "line"),
      ], [say("The crossed-out line is still there. It can wait until tomorrow.")]),
    ])]),
    ifDay(20, [unless("d20.folder", [
      say("The blue sheet is here. Two colour tests are tucked behind the journal, waiting for a place on the wall."),
      givePoster("green"), givePoster("pink"), objective("d20", "folder"),
    ], [say("The colour tests are out of the folder and ready for the wall.")])]),
  ],

  apt_kettle: [
    unless(
      "kettle",
      [
        say("The kettle clicks. Rain on the window does the rest of the work."),
        stat({ energy: 14, mood: 3 }),
        flag("kettle"),
      ],
      [say("You already had the good cup. The second one is just hot water and denial.")],
    ),
  ],

  apt_fridge: [
    say("A December card from Dad, a bus pass, and your handwriting on a scrap:"),
    say("Voice — Dragon Alley.\nBallet — Victoria Academy of Ballet.\nPACE — the rehearsal room.\nClaremont — the bus, weekday mornings."),
    say("Someone has drawn a star on the 24th and refused to explain it. You allow this."),
  ],

  apt_sofa: [say("The sofa knows things about naps it will not be sharing today.")],

  apt_wardrobe: [
    choose("The rail in your room.", [
      ["Pink tee and jeans", [wear("casual"), say("Dusty pink, one shoulder, dark jeans. The version of you that walks to the bus.")]],
      [
        "Floral tea dress",
        [
          ifOutfit(
            "floral",
            [wear("floral"), say("Blue flowers, a collar, black character shoes. You stand a little taller in it.")],
            [say("That dress is a Value Village promise. It shows up when December 1 is actually finished.")],
          ),
        ],
      ],
      [
        "Propeller stage kit",
        [
          ifOutfit(
            "stage",
            [wear("stage"), say("Yellow, red, rainbow socks, and a propeller that has opinions. You are extremely a person in a musical.")],
            [say("The beanie with the propeller is still at school, or in a bag you have not earned yet.")],
          ),
        ],
      ],
      [
        "Rehearsal pink",
        [
          ifOutfit(
            "dance",
            [wear("dance"), say("Black wrap, hot-pink waistband, hot-pink headband. Your hair knows this one.")],
            [say("That one lives at PACE until rehearsal says you can take it home.")],
          ),
        ],
      ],
      [
        "Secondhand wool cardigan",
        [
          ifOutfit("wool", [wear("wool"), say("Warm sleeves, soft shoulders, and pockets big enough for the bus pass.")],
            [say("That cardigan is still on the long rack at Value Village.")]),
        ],
      ],
      [
        "Harbour raincoat",
        [
          ifOutfit(
            "mac",
            [wear("mac"), say("Pale yellow, a bit too big, exactly right for the walk to the bus.")],
            [say("That coat is still inside a lantern you have not opened.")],
          ),
        ],
      ],
      ["Close it", [say("The door sticks, then doesn't.")]],
    ]),
  ],
  bus_routes: [
    say("A shelter board with no route numbers. You know the rides by how long the rain lasts."),
    choose("Where to?", [
      ["Chinatown", [go(ROOMS.leaveHome)]],
      ["Inner Harbour", [go(ROOMS.harbour)]],
      ["Claremont Secondary", [go(ROOMS.school)]],
      ["PACE", [go(ROOMS.pace)]],
      ["Victoria Academy of Ballet", [go(ROOMS.ballet)]],
      ["Mayfair Mall", [go(ROOMS.mayfair)]],
      ["Uptown Mall", [go(ROOMS.uptown)]],
      ["Value Village", [go(ROOMS.village)]],
      ["Not now", [say("The bus sighs. You let it.")]],
    ]),
  ],
  harbour_rowan: [
    say("If you squint, the legislature is a cake. Don't quote me. The water is the part that matters.", "Rowan"),
    say("December lights on the causeway go on before anyone admits it's dark.", "Rowan"),
  ],
  ballet_pell: [
    onDay({ 4: [
      unless("d4.barre", [
        say("The radiator at home is ambitious. Here we have a piano and a floor that tells the truth.", "Ms. Pell"),
        say("Again, with room in your shoulders. The movement doesn't need permission to be yours.", "Ms. Pell"),
        choose("One more pass across the floor?", [
          ["Try the slower count", [say("You find the beat after everyone else and keep it. That's enough to make it yours."), stat({ energy: -8, mood: 7 }), objective("d4", "barre")]],
          ["Ask to mark it first", [say("Ms. Pell counts with you once. On the next pass, your feet remember."), stat({ energy: -5, mood: 5 }), objective("d4", "barre")]],
        ]),
      ], [say("Soft knees. The month is long.", "Ms. Pell")]),
    ], 12: [
      unless("d12.warmup", [say("Check in at the barre first. Tell me what your ankle is saying.", "Ms. Pell")], [
        unless("d12.variation", [
          say("You told me the ankle feels tired. Thank you. We can mark the turn and keep the music.", "Ms. Pell"),
          choose("A version of the variation for today:", [
            ["Mark the turn", [say("You trace the turn without weight on the sore side. The phrase still has a shape."), stat({ energy: -3, mood: 6 }), objective("d12", "variation")]],
            ["Work the upper body", [say("You keep the arms and phrasing, and leave the jump out. Ms. Pell nods."), stat({ energy: -2, mood: 5 }), objective("d12", "variation")]],
          ]),
        ], [say("You listened and adapted. That's work too.", "Ms. Pell")]),
      ]),
    ] }),
  ],
  ballet_barre12: [
    unless("d12.warmup", [
      say("At the barre, you warm up slowly. The ankle still asks for less today, so you tell Ms. Pell before the variation."),
      objective("d12", "warmup"),
    ], [say("The barre is cool under your hand. You have already checked in.")]),
  ],
  ballet_mirror: [
    onDay({ 4: [
      unless("d4.barre", [say("The mirrors can wait. Ms. Pell has called everyone to the barre.")], [
        unless("d4.mirror", [
          say("The room is emptying. In the mirror you can still see the shape of the last phrase."),
          journal("After barre", "Today I tried again, and the second try belonged to me. I don't need to make that into a lesson. I just want to remember it."),
          objective("d4", "mirror"),
        ], [say("The mirror gives you the same room. You are the part that changed.")]),
      ]),
    ], 13: [
      unless("d13.mirror", [
        say("Four notes are pencilled low on the mirror, followed by a rest. The initial beside them is H."),
        say(CLUES.mirror.text),
        clue("mirror"),
        objective("d13", "mirror"),
      ], [say("The pencil marks are faint. Your journal has them safely copied.")]),
    ] }),
  ],
  ballet_piano13: [
    unless("d13.mirror", [say("The mirror has the notes. Look there before you try them.")], [
      unless("d13.piano", [
        say("You try the four notes once. The rest after them feels longer than the notes themselves."),
        journal("Four notes at the piano", "The notes fit the held beat Ren and I found. I don't know the ending yet, but I can hear where a breath belongs."),
        objective("d13", "piano"),
      ], [say("The piano gives you the same four notes. You let the rest stay quiet.")]),
    ]),
  ],
  ballet_exit: [
    ifDay(4, [
      unless("d4.mirror", [say("Your bag is ready, but take one more look at the studio first.")], [
        say("The doors breathe cold air. The bus stop is a short walk and a long thought away."),
        flag("d4.left"),
        dest("home"),
        go(ROOMS.bus),
      ]),
    ], [ifDay(12, [unless("d12.variation", [say("Ms. Pell is waiting to finish the adapted variation.")], [
      say("You leave the academy at your own pace."), flag("d12.left"), dest("home"), go(ROOMS.bus),
    ])], [ifDay(13, [unless("d13.piano", [say("Try the pencilled notes at the piano first.")], [
      say("The studio lights are still on when you step out."), flag("d13.left"), dest("home"), go(ROOMS.bus),
    ])], [say("The academy doors open onto the bus stop."), dest("home"), go(ROOMS.bus)])])]),
  ],
  mayfair_coats: [
    onDay({ 5: [
      unless("d5.coats", [
        say("The window holds three coats, all winter and impossible sleeves. One is nearly your colour."),
        say("You picture wearing it to school, then putting it back here. Looking was enough today."),
        journal("A coat in the window", "I didn't buy it. I liked the person I imagined in it, and then I remembered I can be that person in my own jacket."),
        objective("d5", "coats"),
      ], [say("The coat is still there. It doesn't need you to decide anything.")]),
    ] }),
  ],
  mayfair_pretzel: [
    onDay({ 5: [
      unless("d5.coats", [say("The smell is excellent. You want to see the coat window first.")], [
        unless("d5.pretzel", [
          say("The pretzel stand is warm enough to make the whole corridor feel less like December."),
          choose("A small Saturday choice:", [
            ["Buy a pretzel ($5)", [
              ifMoney(5, [stat({ money: -5, energy: 8, mood: 4 }), say("Salt on your sleeve, warmth in your hands. Worth the five dollars.")],
                [say("You check your wallet. The smell is free, at least.")]),
              objective("d5", "pretzel"),
            ]],
            ["Save the money", [say("You keep the bus money and the smell. Both travel home with you."), objective("d5", "pretzel")]],
          ]),
        ], [say("The stand is closing its little metal shutters for the evening.")]),
      ]),
    ] }),
  ],
  mayfair_exit: [
    ifDay(5, [
      unless("d5.pretzel", [say("You have time for one more stop inside.")], [
        say("Outside, the bus windows glow against the early dark."),
        flag("d5.left"),
        dest("home"),
        go(ROOMS.bus),
      ]),
    ], [ifDay(14, [unless("d14.shelter", [say("The rain shelter is right by the doors. Wait a moment there.")], [
      say("The next bus has room for you and your dry sleeves."), flag("d14.left"), dest("home"), go(ROOMS.bus),
    ])], [say("Outside Mayfair, a bus is waiting at the curb."), dest("home"), go(ROOMS.bus)])]),
  ],
  mayfair_canopy14: [
    unless("d14.shelter", [
      say("Under the canopy, the rain makes a soft, even sound. The bus you missed has gone somewhere useful without you."),
      journal("The polite rain", "I missed a bus and caught the next. Waiting under the canopy felt like a little room the afternoon made for me."),
      objective("d14", "shelter"),
    ], [say("The canopy still keeps the rain an arm's length away.")]),
  ],
  uptown_food: [
    onDay({ 7: [
      unless("d7.food", [
        say("The food court hums in several languages and one shared sound: trays finding tables."),
        choose("An empty seat by the plants.", [
          ["Sit and warm up", [say("Your sleeves dry slowly. You let the noise happen around you."), stat({ energy: 5, mood: 5 }), objective("d7", "food")]],
          ["Walk one lap first", [say("One loop through the light, then the seat feels like a choice."), stat({ energy: -3, mood: 6 }), objective("d7", "food")]],
        ]),
      ], [say("The same seat is free. You could stay a little longer.")]),
    ] }),
  ],
  uptown_window: [
    onDay({ 7: [
      unless("d7.food", [say("You want somewhere warm to sit first.")], [
        unless("d7.window", [
          say("Rain runs down the glass in crooked parallel lines. The bus stop is a small square of light below."),
          journal("Uptown window", "Tonight was just a food court and a rainy window. I didn't need a clue. The ordinary parts of December count too."),
          objective("d7", "window"),
        ], [say("The rain is still deciding where to go.")]),
      ]),
    ] }),
  ],
  uptown_jacket16: [
    unless("d16.jacket", [
      say("The jacket has a broad, easy shoulder and a lining the colour of a cloudy morning."),
      choose("You can look without buying.", [
        ["Try to picture it with your own clothes", [say("You see it with your jeans, then with someone else's. It can stay in the window."), objective("d16", "jacket")]],
        ["Leave it as a window story", [say("A good shoulder is a nice thing to notice. You leave the jacket for the next person."), objective("d16", "jacket")]],
      ]),
    ], [say("The jacket is still under the bright glass. You already chose to leave it.")]),
  ],
  uptown_bench16: [
    unless("d16.jacket", [say("The jacket window is just around the corner.")], [
      unless("d16.bench", [
        say("You sit where the bus stop is visible through the glass. Your own jacket is warm enough."),
        journal("A good shoulder", "The jacket in the window had a good shoulder. I left it there. On the bench I realized I was thinking about the person inside a coat, not the coat itself."),
        objective("d16", "bench"),
      ], [say("The bench is empty again. The thought came with you.")]),
    ]),
  ],
  uptown_exit: [
    ifDay(7, [
      unless("d7.window", [say("One more look at the rain before you leave.")], [
        say("The mall doors open on cold air. Your bus is at the curb, doors still wide."),
        flag("d7.left"), dest("home"), go(ROOMS.bus),
      ]),
    ], [ifDay(16, [unless("d16.bench", [say("Take one quiet minute on the bench before the bus.")], [
      say("You leave the jacket in the window and head for the bus."),
      flag("d16.left"), dest("home"), go(ROOMS.bus),
    ])], [say("The Uptown doors open onto the bus stop."), dest("home"), go(ROOMS.bus)])]),
  ],
  village_clerk: [
    say("Value Village. If it fits and it has a story, it's probably in aisle three.", "Clerk"),
    say("The floral things go fast. You already have an eye for them.", "Clerk"),
  ],
  village_rack: [
    onDay({ 9: [
      unless("d9.rack", [
        say("A long rack of sleeves, labels, and winters that belonged to someone else first."),
        say("You let the hangers click past until one soft grey sleeve stops your hand."),
        objective("d9", "rack"),
      ], [say("The rack has changed by three hangers since you last looked.")]),
    ] }),
  ],
  village_tag: [
    onDay({ 9: [
      unless("d9.rack", [say("Start with the long rack. The little tag will still be here.")], [
        unless("d9.tag", [
          say("The cardigan is wool, mended once at the cuff. The tag says twelve dollars."),
          choose("Bring it home?", [
            ["Buy the cardigan ($12)", [
              ifMoney(12, [stat({ money: -12, mood: 5 }), giveOutfit("wool"), say("You pay for it and fold it into your bag. The mended cuff faces up.")],
                [say("Twelve dollars is more than your wallet has today. You fold it back on the shelf.")]),
              journal("The wool cardigan", "A mended cuff and a label from someone else's winter. I liked how it felt, whether or not it came home."),
              objective("d9", "tag"),
            ]],
            ["Leave it for someone else", [
              say("You put the hanger back carefully. A story can stay in the shop and still be yours to remember."),
              journal("The wool cardigan", "A mended cuff and a label from someone else's winter. I left it for the next person, and kept the feeling."),
              objective("d9", "tag"),
            ]],
          ]),
        ], [say("You remember the cuff better than the price.")]),
      ]),
    ] }),
  ],
  village_exit: [
    ifDay(9, [
      unless("d9.tag", [say("The wool cardigan is still waiting at the end of the rack.")], [
        say("You leave Value Village with the sound of hangers in your ears."),
        flag("d9.left"), dest("home"), go(ROOMS.bus),
      ]),
    ], [say("The bus stop is outside Value Village."), dest("home"), go(ROOMS.bus)]),
  ],

  apt_poster: [
    ifDay(20, [
      unless("d20.folder", [say("The colour tests are still tucked into the folder at your desk.")], [
        unless("d20.blue", [
          say("You square up the blue poster. It has been here longest, so it gets the first space."),
          hang("blue"), objective("d20", "blue"),
        ], [unless("d20.green", [
          say("The green sheet goes beside the blue. The wall starts to have a rhythm."),
          hang("green"), objective("d20", "green"),
        ], [unless("d20.pink", [
          say("The pink sheet takes the last space. Three colours, none of them asking permission."),
          hang("pink"), objective("d20", "pink"),
        ], [say("All three posters are up. {{dog}} has not reviewed them yet.")])])]),
      ]),
    ], [
      say("The bedroom wall. Nails, a little regret, room for more."),
      choose(null, [
        ["Hang the blue squares", [hang("blue"), say("Four blocks of blue. You painted it in that Weezer mood — not their cover, yours. You hear the band anyway.")]],
        ["Hang the green squares", [ifPoster("green", [hang("green"), say("Mossy squares beside the blue. The wall is starting to look like a record shop that pays its rent.")], [say("You don't have the green one yet. Jules might. The wall can wait.")])]],
        ["Hang the pink squares", [ifPoster("pink", [hang("pink"), say("Pink as a throat lozenge and a spotlight. It looks right next to the others, which is to say: like you.")], [say("No pink squares yet. Rehearsal rooms are where unclaimed things live.")])]],
      ]),
    ]),
  ],

  chin_home: [
    ifDay(1, [when("d1.clue", [flag("d1.home")])]),
    ifDay(8, [when("d8.lamp", [objective("d8", "home")])]),
    ifDay(11, [when("d11.gate", [objective("d11", "home")])]),
    ifDay(18, [when("d18.stairs", [objective("d18", "home")])]),
    ifDay(19, [when("d19.left", [objective("d19", "home")])]),
    say("Your building. The stairwell does its soup-and-rain impression."),
    go(ROOMS.comeHome),
  ],

  chin_studio: [
    say("The studio door in Dragon Alley. Warm air, a little dust, the ghost of a scale."),
    ifDay(8, [flag("d8.entered")]),
    ifDay(19, [flag("d19.entered")]),
    go(ROOMS.studioIn),
  ],

  chin_dragon: [
    say("Dragon Alley. Narrow enough that your shoulders remember it. Your voice lesson lives a few steps along, under the lamp that can't sit still."),
  ],

  chin_fantan: [
    say("Fan Tan Alley. A slit of brick and other people's kitchens. You could touch both walls, and you don't, because you were raised right."),
    ifDay(11, [objective("d11", "alley")]),
  ],
  chin_window11: [
    unless("d11.alley", [say("The alley is a few steps behind you. Take them slowly.")], [
      unless("d11.window", [
        say("A kitchen window is fogged at the edge. You hear a pot lid, a laugh, and a chair being pulled closer to a table."),
        journal("Fan Tan, evening", "Someone else's dinner was happening just beyond the brick. I didn't need to know whose. The alley felt lived in, and so did I."),
        objective("d11", "window"),
      ], [say("The window glows. You keep walking, leaving their evening to them.")]),
    ]),
  ],
  chin_gate11: [
    unless("d11.window", [say("The warm window is still farther down Fan Tan.")], [
      unless("d11.gate", [
        say("The Gate's red roof catches the last grey light. Behind you, the alley keeps its dinner sounds."),
        objective("d11", "gate"),
      ], [say("The Gate is a way through, not a finish line.")]),
    ]),
  ],

  chin_lamp: [
    onDay({ 8: [
      unless("d8.piano", [say("The lamp flickers. The phrase is still waiting at the studio piano.")], [
        unless("d8.lamp", [
          say("The lamp catches the last note of your scale. For once you don't chase the sound; you let it fade."),
          journal("A note in the alley", "The last note didn't need a word today. I let it end and heard the space after it. Maybe that's what the bridge needed."),
          objective("d8", "lamp"),
        ], [say("The alley is quiet. The note is still yours.")]),
      ]),
    ] }),
    ifDay(1, [unless(
      "d1.lesson",
      [say("A lamp over Dragon Alley stutters. Probably the damp. Probably.")],
      [
        unless(
          "clue.lyric",
          [
            say("The lamp stutters again. A scrap of paper lifts off the brick like it was waiting for a draft."),
            say(CLUES.lyric.text),
            say("The handwriting isn't yours, or Amy's, or anyone who texts you. It's careful, and a little old."),
            clue("lyric"),
            objective("d1", "clue"),
            stat({ mood: 4 }),
          ],
          [say("The lamp keeps its own time. You already have the scrap.")],
        ),
      ],
    )]),
  ],

  chin_starbucks: [
    say("Starbucks. It smells like sugar, steam, and every jacket in Victoria drying at once."),
    choose("The board is small. Your wallet is smaller, but game.", [
      [
        `Peppermint mocha ($${tuning.mochaCost})`,
        [
          ifMoney(
            tuning.mochaCost,
            [
              stat({ money: -tuning.mochaCost, energy: 22, mood: 4, caffeine: 1 }),
              ifJittery(
                [say("It tastes like a candy cane that has joined a band. Your footnotes vibrate.")],
                [say("Sweet, hot, and slightly more awake than the weather.")],
              ),
            ],
            [say("Your card declines in a polite Canadian way. The barista has seen this and does not make it a thing.")],
          ),
        ],
      ],
      [
        `Hot chocolate ($${tuning.cocoaCost})`,
        [
          ifMoney(
            tuning.cocoaCost,
            [
              stat({ money: -tuning.cocoaCost, energy: 14, mood: 6 }),
              say("No caffeine. Just a cup you can hold with both hands, which is the point of December."),
            ],
            [say("Even cocoa costs money. Tragic, seasonal, true.")],
          ),
        ],
      ],
      ["Not today", [say("You leave the line to people who already chose.")]],
    ]),
  ],

  chin_bus: [
    onDay({
      1: [say("You don't need the bus today. Dragon Alley is a two-minute squeeze and a lifetime of narrow.")],
      2: [
        say("The bus sighs open. No route number in your head — just the school stop, and the shape of the ride."),
        flag("d2.boarded"),
        dest("school"),
        go(ROOMS.bus),
      ],
      3: [
        say("Rehearsal bus. Same seats, different stomach."),
        flag("d3.boarded"),
        dest("pace"),
        go(ROOMS.bus),
      ],
      4: [
        say("The bus doors fold open. You check for the hair tie once more and climb aboard."),
        flag("d4.boarded"),
        dest("ballet"),
        go(ROOMS.bus),
      ],
      5: [
        say("Saturday bus. A paper bag rustles somewhere behind you. Mayfair's lights are already on."),
        flag("d5.boarded"),
        dest("mayfair"),
        go(ROOMS.bus),
      ],
      6: [
        say("The Sunday bus is half empty. You keep tapping the missing measure on your knee."),
        flag("d6.boarded"),
        dest("pace"),
        go(ROOMS.bus),
      ],
      7: [
        say("The Uptown bus carries wet coats and people going somewhere with a roof."),
        flag("d7.boarded"), dest("uptown"), go(ROOMS.bus),
      ],
      9: [
        say("The bus to Value Village has empty seats and a wet floor. You keep the bag for later."),
        flag("d9.boarded"), dest("village"), go(ROOMS.bus),
      ],
      10: [
        say("Assembly day. Someone on the bus is carrying a folded cardboard snowflake the size of their head."),
        flag("d10.boarded"), dest("school"), go(ROOMS.bus),
      ],
      12: [
        say("You board for the academy with your dance shoes and a plan to speak up if the ankle still feels tired."),
        flag("d12.boarded"), dest("ballet"), go(ROOMS.bus),
      ],
      13: [
        say("The academy bus comes through the rain. You make a small space for the journal on your lap."),
        flag("d13.boarded"), dest("ballet"), go(ROOMS.bus),
      ],
      14: [
        unless("d14.miss", [
          say("The first bus pulls away before you reach the stop. You let it go and step under the shelter."),
          objective("d14", "miss"),
        ], [
          say("The next bus arrives. The driver waits while you shake the rain from your sleeve."),
          flag("d14.boarded"), dest("mayfair"), go(ROOMS.bus),
        ]),
      ],
      15: [
        say("The Claremont bus has a dry seat by the window. Your journal rides in your lap."),
        flag("d15.boarded"), dest("school"), go(ROOMS.bus),
      ],
      16: [
        say("Uptown's bright windows pass by once before the bus turns in."),
        flag("d16.boarded"), dest("uptown"), go(ROOMS.bus),
      ],
      17: [
        say("The PACE bus is almost empty. You think of one lamp in a room waiting for people."),
        flag("d17.boarded"), dest("pace"), go(ROOMS.bus),
      ],
      21: [
        say("The bus to PACE carries a folded costume bag and the usual wet coats."),
        flag("d21.boarded"), dest("pace"), go(ROOMS.bus),
      ],
      22: [say("You hold the journal open to the unfinished page as the bus turns toward PACE."), flag("d22.boarded"), dest("pace"), go(ROOMS.bus)],
      23: [say("Dress rehearsal. A few more people than usual ride in silence with costume bags."), flag("d23.boarded"), dest("pace"), go(ROOMS.bus)],
      24: [say("The Christmas Eve bus is quiet. You keep a thumb on the last page of the journal."), flag("d24.boarded"), dest("pace"), go(ROOMS.bus)],
    }),
  ],

  studio_okada: [
    onDay({ 8: [
      unless("d8.lesson", [
        say("Have you been humming something between lessons?", "Amy"),
        say("You nod. The whole truth is in the journal, but the nod is enough for a start."),
        say("Sing the scale down and leave space after the last note. Don't grab the silence.", "Amy"),
        stat({ energy: -4, mood: 5 }), objective("d8", "lesson"),
      ], [say("The space after the last note is part of the phrase.", "Amy")]),
    ], 19: [
      unless("d19.lesson", [
        say("Sing as much as you know. Leave the missing bars quiet instead of inventing them.", "Amy"),
        say("You sing the fragments. The silence between them has a place in the piece now."),
        stat({ energy: -5, mood: 5 }), objective("d19", "lesson"),
      ], [say("The honest version is the useful one today.", "Amy")]),
    ] }),
    ifDay(1, [unless(
      "d1.lesson",
      [
        say("You sound like December. A little tired, a little bright. We'll use both.", "Amy"),
        say("Hum the middle of your range. Not pretty. Honest.", "Amy"),
        say("You hum. The studio window rattles, in approval or in wind. You take the approval."),
        say("Water after, please. The sweet stuff can wait until you've sung.", "Amy"),
        stat({ mood: 6 }),
        objective("d1", "lesson"),
      ],
      [say("We already did the work today. Go be a person.", "Amy")],
    )]),
  ],

  studio_piano: [
    onDay({ 8: [
      unless("d8.lesson", [say("Amy is still waiting for the scale.")], [
        unless("d8.piano", [
          say("You tap the bridge's missing count on the piano lid. Amy gives you one starting note."),
          choose("Try the phrase:", [
            ["Sing the held beat", [say("You leave the breath where Ren left it. The notes have room now."), stat({ mood: 6 }), objective("d8", "piano")]],
            ["Hum it first", [say("The hum finds the shape. The sung version follows without a fight."), stat({ mood: 5 }), objective("d8", "piano")]],
          ]),
        ], [say("The piano has given you all it can for today.")]),
      ]),
    ], 19: [
      unless("d19.lesson", [say("Amy wants to hear the fragments first.")], [
        unless("d19.piano", [
          say("You play the four notes and hold the rest for its full count."),
          when("clue.lastline", [say("The line you kept in the journal is ready for a quiet try.")],
            [say("The final line is still missing. You leave its space open.")]),
          choose("How do you finish this try?", [
            ["Leave the missing bars quiet", [say("The room gives the silence its full length. Amy nods."), stat({ mood: 6 }), objective("d19", "piano")]],
            ["Hum only the shape", [say("You hum where the words aren't ready. The phrase stays honest."), stat({ mood: 5 }), objective("d19", "piano")]],
          ]),
        ], [say("The piano is quiet again. The unfinished bars can wait.")]),
      ]),
    ] }),
    ifDay(1, [say("Amy's piano. The lid holds a pencil and no secrets you are meant to read yet.")]),
  ],

  studio_water: [
    say("You drink the water like someone who was just told to. It helps. Annoying, that."),
    stat({ energy: 6 }),
  ],

  studio_exit: [
    ifDay(8, [
      unless("d8.piano", [say("The piano phrase is still waiting for you.")], [
        say("Back into Dragon Alley. The lamp is awake before you are ready to be."),
        flag("d8.left"), go(ROOMS.studioOut),
      ]),
    ], [ifDay(19, [unless("d19.piano", [say("Give the song one honest try at the piano before you go.")], [
      say("You step into Dragon Alley with the unfinished song still yours."), flag("d19.left"), go(ROOMS.studioOut),
    ])], [say("Back into Dragon Alley. The lamp is still negotiating with itself."), go(ROOMS.studioOut)])]),
  ],

  bus_driver: [say("The driver nods, the way you nod at weather you both intend to survive.", "Driver")],
  fisgard_pinball: [say("516 Fisgard Street. Warm neon hums from the pinball machines inside.")],
  market_lift: [say("A brass-gated heritage freight lift tucked into the Market Square brick.")],
  market_butter: [say("A sunny Market Square diner window with hotcakes sizzling on the griddle.")],
  market_trivia: [say("String lights glow above the Market Square courtyard stage. A brass microphone waits centre stage.")],
  fantan_mystery: [say("Red paper lanterns sway beside a weathered mystery noticeboard at the brick mouth of Fan Tan Alley.")],
  harbour_ferry_berth: [say("The MV Salish Crossing is made fast at the Inner Harbour berth. A brass gangway waits for crew.")],
  douglas_bus_race: [say("Route 30 sits ready along Douglas Street. A brass starter lantern marks the express run.")],
  carillon_tsunami: [say("Fifty-two Dutch bronze bells hang above the Royal BC Museum lawn. A rising wave waits below.")],
  empress_lava: [say("Warm light glows inside the Fairmont Empress parlour. The velvet sofas are looking awfully inviting.")],
  blue_bridge_dash: [say("Victoria's new white rolling-ring drawbridge spans the Inner Harbour and glows electric blue at night. Time the lift or hit the cyan bypass kicker!")],

  bus_window: [
    onDest({
      school: [say("Rain, then the hill, then Claremont coming up like a memory you have every weekday.")],
      pace: [say("Shop lights smear into ribbons. Your knee bounces. Not from caffeine. Probably.")],
      ballet: [say("Quadra Street, wet glass, and your reflection rehearsing before you get there.")],
      mayfair: [say("The streets widen, the windows brighten, and the mall comes into view.")],
      uptown: [say("Streetlights turn each raindrop white for a second. Uptown's windows are ahead.")],
      village: [say("The bus turns past shops and rain-polished curb. A long rack waits somewhere ahead.")],
      home: [say("Chinatown's lanterns show up before the stop does. Your shoulders drop without a meeting about it.")],
      none: [say("The window is a television with the sound off.")],
    }),
  ],

  bus_cord: [
    onDest({
      school: [
        say("You stand before the stop. Claremont's hill is already in your knees."),
        ifDay(2, [objective("d2", "bus")]),
        ifDay(10, [objective("d10", "bus")]),
        ifDay(15, [objective("d15", "bus")]),
        ride(),
      ],
      pace: [
        say("Your stop. The rehearsal room is close. So is the feeling that the light in there has opinions."),
        ifDay(3, [objective("d3", "bus")]),
        ifDay(6, [objective("d6", "bus")]),
        ifDay(17, [objective("d17", "bus")]),
        ifDay(21, [objective("d21", "bus")]),
        ifDay(22, [objective("d22", "bus")]),
        ifDay(23, [objective("d23", "bus")]),
        ifDay(24, [objective("d24", "bus")]),
        ride(),
      ],
      ballet: [
        say("The academy is close. Shoes, water, hair tie: all present, for once."),
        ifDay(4, [objective("d4", "bus")]),
        ifDay(12, [objective("d12", "bus")]),
        ifDay(13, [objective("d13", "bus")]),
        ride(),
      ],
      mayfair: [
        say("Mayfair stop. No appointment, no bell, just an afternoon."),
        ifDay(5, [objective("d5", "bus")]),
        ifDay(14, [objective("d14", "bus")]),
        ride(),
      ],
      uptown: [
        say("Uptown stop. The food court is still bright against the early dark."),
        ifDay(7, [objective("d7", "bus")]),
        ifDay(16, [objective("d16", "bus")]), ride(),
      ],
      village: [
        say("Value Village stop. The windows are a little fogged and the doors are open."),
        ifDay(9, [objective("d9", "bus")]), ride(),
      ],
      home: [
        say("Home stop. The alley does its lantern thing."),
        ifDay(2, [flag("d2.home")]),
        ifDay(3, [flag("d3.home")]),
        ifDay(4, [objective("d4", "home")]),
        ifDay(5, [objective("d5", "home")]),
        ifDay(6, [objective("d6", "home")]),
        ifDay(7, [objective("d7", "home")]),
        ifDay(9, [objective("d9", "home")]),
        ifDay(10, [objective("d10", "home")]),
        ifDay(12, [objective("d12", "home")]),
        ifDay(13, [objective("d13", "home")]),
        ifDay(14, [objective("d14", "home")]),
        ifDay(15, [objective("d15", "home")]),
        ifDay(16, [objective("d16", "home")]),
        ifDay(17, [objective("d17", "home")]),
        ifDay(21, [objective("d21", "home")]),
        ifDay(22, [objective("d22", "home")]),
        ifDay(23, [objective("d23", "home")]),
        ifDay(24, [objective("d24", "home")]),
        ride(),
      ],
      none: [say("The cord dings. The driver waits for an actual destination, which is fair.")],
    }),
  ],

  school_jules: [
    unless(
      "d2s.jules",
      [
        say("You look like you solved a mystery and then lost the page.", "Jules"),
        say("Also, the art room was throwing out colour tests. This one is mossy. It's yours.", "Jules"),
        givePoster("green"),
        stat({ mood: 8 }),
        objective("d2s", "jules"),
      ],
      [say("Lunch is real food, just so we're clear. The neon cans are a hobby.", "Jules")],
    ),
  ],

  school_alvarez: [
    ifDay(15, [
      unless("d15.page", [say("The newly sorted cart is along the wall. I left the music books on top.", "Mr. Alvarez")], [
        unless("d15.alvarez", [
          say("It came in with a box of programs. I don't know who kept the page, only that someone thought it worth keeping.", "Mr. Alvarez"),
          say("Take a copy. Leave the original in the school archive.", "Mr. Alvarez"),
          journal("A page with a history", "Mr. Alvarez says the bridge page came with donated programs. I copied it and left the original at Claremont, where someone else can find its history too."),
          objective("d15", "alvarez"),
        ], [say("The original stays in the archive. Your copy can go home.", "Mr. Alvarez")]),
      ]),
    ], [say("Local history's on the cart if that music elective is still eating paper.", "Mr. Alvarez"),
      say("If something falls out of a book, it was probably trying to.", "Mr. Alvarez")]),
  ],

  school_cart: [
    ifDay(2, [unless(
      "clue.program",
      [
        say("You pull a thin book on local theatres. Something slides out that was never a bookmark."),
        say(CLUES.program.text),
        say("It isn't in any catalogue you can see. Donations box, probably. People leave whole lives in paperbacks."),
        clue("program"),
        objective("d2", "library"),
        stat({ mood: 5 }),
      ],
      [say("The cart is just a cart again. You keep a hand near your pocket anyway.")],
    )], [ifDay(15, [unless("d15.page", [
      say("A second page is tucked between two programs. Four notes lead into a long, deliberate rest."),
      when("clue.mirror", [say("You recognise them from the academy mirror.")]),
      say(CLUES.bridge.text),
      clue("bridge"),
      objective("d15", "page"),
    ], [say("Your copy is in the journal. The original belongs in the archive.")])],
      [say("A donation cart of local-history books. Today none of them is trying to be a message.")])]),
  ],

  school_assembly: [
    unless("d10.assembly", [
      say("The gym chairs scrape in a wave. You find a place near the back, with a clear view of the stage."),
      choose("The chorus starts. You know the words.", [
        ["Sing under your breath", [say("Your voice joins the room without needing to lead it."), stat({ mood: 6 }), objective("d10", "assembly")]],
        ["Just listen", [say("You follow every line in your head. That counts as being here."), stat({ mood: 4 }), objective("d10", "assembly")]],
      ]),
    ], [say("The assembly is finished. A few chairs are still in crooked rows.")]),
  ],
  school_program10: [
    unless("d10.assembly", [say("The program can wait until the music is done.")], [
      unless("d10.program", [
        say("The folded program lists student names, songs, and someone who drew a star in the margin."),
        say("No mystery this time. You know the person who drew it: Jules, in green pen."),
        journal("Assembly program", "I stood at the back and knew the words. Jules put a green star in the margin of the program. I kept it because it is from today."),
        objective("d10", "program"),
      ], [say("The green star is still there. Paper is good at keeping small things.")]),
    ]),
  ],

  school_lunch: [
    unless(
      "lunch",
      [
        choose(`Lunch is $${tuning.lunchCost}. Actual food, revolutionary technology.`, [
          [
            "Buy lunch",
            [
              ifMoney(
                tuning.lunchCost,
                [
                  stat({ money: -tuning.lunchCost, energy: 22, mood: 6 }),
                  flag("lunch"),
                  say("You eat it at a table like a person with a plan. The plan is mostly chewing."),
                ],
                [say("The tray stays where it is. Your wallet apologises.")],
              ),
            ],
          ],
          ["Skip it", [say("You will regret this at 2 p.m. and you know that, and you do it anyway.")]],
        ]),
      ],
      [say("You already ate. The cafeteria does not offer seconds of wisdom.")],
    ),
  ],

  school_energy: [
    say("A fridge of cans the colour of highlighters."),
    choose(`Energy drink, $${tuning.energyDrinkCost}.`, [
      [
        "Buy one",
        [
          ifMoney(
            tuning.energyDrinkCost,
            [
              stat({ money: -tuning.energyDrinkCost, energy: 28, caffeine: 1 }),
              ifJittery(
                [say("It tastes like a battery's autobiography. Your eyes do a tiny drumroll.")],
                [say("Cold, sweet, and temporarily invincible. This will last until period 4.")],
              ),
            ],
            [say("The can stays in the fridge, buzzing its little private buzz.")],
          ),
        ],
      ],
      ["Leave it", [say("You leave the can to its career.")]],
    ]),
  ],

  school_exit: [
    ifDay(2, [unless(
      "d2.library",
      [say("Library block isn't a rumour. The cart is upstairs in every sense that matters.")],
      [
        say("You catch the bus at the loop out front. No route number. Your legs know the stop."),
        flag("d2.left"),
        dest("home"),
        go(ROOMS.bus),
      ],
    )], [ifDay(10, [unless("d10.program", [say("The program is still folded near the assembly stage.")], [
      say("You step out to the bus loop with the program in your pocket."),
      flag("d10.left"), dest("home"), go(ROOMS.bus),
    ])], [ifDay(15, [unless("d15.alvarez", [say("Before you leave, ask Mr. Alvarez where the page came from.")], [
      say("The Claremont bus loop is quiet. The copy of the bridge page is in your bag."),
      flag("d15.left"), dest("home"), go(ROOMS.bus),
    ])], [say("The Claremont bus loop is just outside."), dest("home"), go(ROOMS.bus)])])]),
  ],

  pace_sam: [
    unless(
      "d3s.sam",
      [
        say("If the ghost light is on, it's on. Don't be weird about it. Be on time.", "Sam"),
        say("It isn't a ghost. It's a lamp we leave so the room isn't empty, and so nobody meets a platform with their shins. I'm romantic and practical.", "Sam"),
        objective("d3s", "sam"),
        stat({ mood: 4 }),
      ],
      [say("Lamp stays on. You stay great. That's the whole lecture.", "Sam")],
    ),
  ],
  pace_sam17: [
    unless("d17.sam", [
      say("One light stays on so nobody walks into the set in the dark. That's the practical answer.", "Sam"),
      say("The other answer is that an empty room shouldn't have to go entirely dark between people.", "Sam"),
      say("You can call it a ghost light. I call it good company and fewer bruised shins.", "Sam"),
      objective("d17", "sam"),
    ], [say("The lamp stays on after we leave. You'll see it by the piano.", "Sam")]),
  ],

  pace_ren: [
    unless(
      "d3.rehearse",
      [
        say("You're on time. The room is not. The work light's been blinking since noon.", "Ren"),
        say("We run the quiet scene. No big notes. Say it like you mean it, then let it go.", "Ren"),
        choose("Your line.", [
          ["Say it gently", [stat({ mood: 6 }), say("Ren nods once. That's the one.", "Ren")]],
          ["Say it like a joke", [stat({ mood: 3 }), say("You get a look, then a smile. Save that for the curtain call.", "Ren")]],
          ["Hum it instead", [stat({ mood: 5 }), say("Not the assignment. Kind of perfect anyway.", "Ren")]],
        ]),
        say("That's a wrap for the room. I'm walking Sam toward the bus. The light stays on.", "Ren"),
        unless(
          "d3s.sam",
          [
            say("Sam's note, via me: the ghost light is a tradition. One lamp, so the room remembers people. Also shins.", "Ren"),
            objective("d3s", "sam"),
          ],
          [say("You already got the ghost-light lecture. Try not to look so pleased.", "Ren")],
        ),
        objective("d3", "rehearse"),
        say("The door clicks. The work light ticks. You are, technically, alone."),
      ],
      [say("Ren's already gone. The room keeps the shape of the last thing you said.")],
    ),
  ],

  pace_ren6: [
    unless("d6.rehearse", [
      say("Start at the bridge. The part that makes you hold your breath.", "Ren"),
      choose("How do you take the first phrase?", [
        ["Find the quiet count", [say("You wait one beat, then enter together. The pause sounds deliberate for the first time.", "Ren"), stat({ energy: -7, mood: 6 }), objective("d6", "rehearse")]],
        ["Ask Ren to count you in", [say("Ren taps the piano lid. One, two, then you're both in the same song.", "Ren"), stat({ energy: -5, mood: 5 }), objective("d6", "rehearse")]],
      ]),
    ], [say("That pause was yours. Keep it.", "Ren")]),
  ],
  pace_costume21: [
    unless("d21.tag", [
      say("A coat hangs at the end of the rail. A small tag is sewn into the hem, its letter inked and almost erased."),
      say(CLUES.hem.text),
      clue("hem"), objective("d21", "tag"),
    ], [say("The H is still on the tag. You copied it without taking the costume.")]),
  ],
  pace_ren21: [
    unless("d21.tag", [say("Look at the tag in the coat hem first. Then I'll tell you what I know.", "Ren")], [
      unless("d21.ren", [
        say("The rail came from Lantern Hall when the old youth-night costumes were cleared. That H might be Hale's, or a wardrobe mark.", "Ren"),
        say("A tag tells you a coat was here. It doesn't tell you who stood in it.", "Ren"),
        journal("The costume rail", "Ren confirmed the rail came from Lantern Hall. The H on the hem might belong to Hale, but I won't turn a guess into a fact."),
        objective("d21", "ren"),
      ], [say("Keep the copy of the tag. Leave the coat for rehearsal.", "Ren")]),
    ]),
  ],
  pace_ren22: [unless("d22.ren", [
    say("I found the last sixteen bars in the rehearsal folder. They were filed with the Lantern Hall pages, but I can't prove who wrote them.", "Ren"),
    say("Try them as music first. You can decide what they mean after you hear them.", "Ren"),
    journal("Sixteen bars", "Ren found a final page filed with the Lantern Hall music. The handwriting may be Hale's. I copied the bars, leaving that as a question rather than a fact."),
    objective("d22", "ren"),
  ], [say("The page is at the piano. Take your time with it.", "Ren")])],
  pace_sam23: [unless("d23.sam", [
    say("The work light is plugged into the good outlet. I checked it twice.", "Sam"),
    say("If it flickers, I fix the cable. That's the whole mystery tonight.", "Sam"),
    objective("d23", "sam"),
  ], [say("The light's behaving. Go sing.", "Sam")])],
  pace_ren23: [unless("d23.sam", [say("Sam wants you to check the light before we run the song.", "Ren")], [
    unless("d23.ren", [
      say("Start at the bridge. Let the room answer, then take the last line without rushing.", "Ren"),
      say("You sing the page through once. The held rest feels long, but you keep it."),
      stat({ energy: -8, mood: 6 }), objective("d23", "ren"),
    ], [say("The breath after the bridge is yours now.", "Ren")]),
  ])],
  pace_ren24: [unless("d24.ren", [
    say("You don't owe the room a perfect song. Just the one you've been making.", "Ren"),
    say("Sam has the light. I'll give you the starting note.", "Ren"), objective("d24", "ren"),
  ], [say("When you're ready, stand by the light, then come to the piano.", "Ren")])],

  pace_ghost: [
    unless(
      "d3.ghostTrig",
      [
        flag("d3.ghostTrig"),
        fx("fadeGhost"),
        say("Someone is standing by the back wall, in a coat the colour of old paper. They are not looking at you."),
        say("You take one step. The shape thins out, like a lamp deciding to be a lamp again. No cold. No grab. Just a room that had an extra person, and then didn't."),
        flag("d3.seen"),
        objective("d3", "seen"),
        journal(
          "After rehearsal",
          "I saw someone in the rehearsal room who wasn't in the call. They left before I could be afraid, which I think was the point. The piano has a piece of paper it didn't have at call time.",
        ),
      ],
      [say("The corner is only a corner. Your heart does a normal, unimpressed beat.")],
    ),
  ],

  pace_piano: [
    ifDay(22, [unless("d22.ren", [say("Ren has the page. Ask to hear it first.")], [
      unless("d22.piano", [say("You play sixteen bars slowly. The last four leave room for the line you kept."), stat({ mood: 6 }), objective("d22", "piano")], [say("The final page is in your journal now.")]),
    ])], [ifDay(24, [unless("d24.light", [say("Wait for Ren and take your place by the light first.")], [
      unless("d24.song", [
        say("Ren gives you a starting note. Sam makes room beside the piano. The work light holds steady."),
        say("You sing the scrap from the alley, the bridge from Claremont, and the breath you found at the mirror."),
        say(CLUES.lastline.text),
        say("Nobody answers for a beat. Then Ren does, and Sam, and the small room full of people."),
        journal("The Lantern Song", "I sang the unfinished song through. The last line was the one I nearly crossed out: We can leave one light for whoever comes next."),
        objective("d24", "song"), objective("song", "later"), say(finalReveal),
      ], [say("You have sung it through. The room lets the final note stay gone.")]),
    ])], [
    unless(
      "d3.seen",
      [say("The piano is closed. A rehearsal schedule is taped to the lid with tape that has given up.")],
      [
        unless(
          "clue.note",
          [
            say("A folded note. The handwriting is the same careful, unfamiliar hand as the alley."),
            say(CLUES.note.text),
            say("You read it twice. The second time is quieter."),
            clue("note"),
            objective("d3", "clue"),
            stat({ mood: 5 }),
          ],
          [say("The note is in your journal. The piano is just a piano, which is a relief and also not one.")],
        ),
      ],
    ),
    ])]),
  ],

  pace_light: [
    onDay({
      6: [
        unless("d6.rehearse", [say("Ren is still at the piano. First the song, then the room.")], [
          unless("d6.light", [
            say("The work light blinks twice. You count the pause between, then the one in the bridge."),
            say("They aren't a code. Your ears simply found a way to remember the new phrasing."),
            journal("The held beat", "Ren and I left a breath before the bridge. The lamp blinked twice when the room got quiet. I don't know if those things are connected, but the pause belongs in the song."),
            objective("d6", "light"),
          ], [say("The light stays steady long enough to make you smile.")]),
        ]),
      ],
      3: [say("The work light ticks. In theatre, the lamp you leave on is called a ghost light — so the room isn't empty, and so nobody walks into the set. This one is flickering like it has a second job.")],
      17: [
        unless("d17.sam", [say("Sam wants to show you the light while the room is still open.")], [
          unless("d17.light", [
            say("One lamp holds the edge of the stage. In its small circle, the piano and the exit are easy to find."),
            journal("One lamp", "Sam's ghost light has a practical job and a gentler one. It keeps the room safe between rehearsals. I don't need it to prove the ghost was real to understand why it stays on."),
            objective("d17", "light"),
          ], [say("One steady lamp. Enough to find the way out.")]),
        ]),
      ],
      23: [unless("d23.ren", [say("Run the song with Ren before you leave the light for the night.")], [
        unless("d23.light", [say("Sam checks the plug once more. The lamp stays steady while you find the exit."), objective("d23", "light")], [say("One steady lamp. Enough for tomorrow.")]),
      ])],
      24: [unless("d24.ren", [say("Check in with Ren before you take your place.")], [
        unless("d24.light", [say("You stand in the small circle of light. Everyone else is here too."), objective("d24", "light")], [say("The light is still steady. The piano is waiting.")]),
      ])],
    }),
  ],

  pace_poster: [
    unless(
      "poster.pink",
      [
        say("A sheet of colour tests nobody signed. Four pink squares, the colour of a throat lozenge and a spotlight."),
        say("Sam would say unclaimed props are how shows get ghosts. You're taking the paper, not a sword."),
        givePoster("pink"),
        flag("poster.pink"),
      ],
      [say("The table is down one colour test. Your bag is up one.")],
    ),
  ],

  pace_exit: [
    ifDay(22, [unless("d22.piano", [say("Play the final page before you leave.")], [say("You fold the music into your journal and catch the bus."), flag("d22.left"), dest("home"), go(ROOMS.bus)])], [
    ifDay(23, [unless("d23.light", [say("Check the work light before you go.")], [say("The room is ready for Christmas Eve. You catch the bus."), flag("d23.left"), dest("home"), go(ROOMS.bus)])], [
    ifDay(24, [unless("d24.song", [say("The song is still waiting at the piano.")], [say("You thank Ren and Sam, then take the bus home."), flag("d24.left"), dest("home"), go(ROOMS.bus)])], [
    ifDay(3, [unless("d3.clue", [say("Leaving now would be a waste of a quiet room. Look again.")], [
        say("You catch the bus out front. The driver has definitely seen your black shoes before."),
        flag("d3.left"), dest("home"), go(ROOMS.bus),
      ])], [ifDay(6, [unless("d6.light", [say("You want one quiet minute by the work light first.")], [
        say("Ren locks up behind you. The bus shelter has enough roof for two people and one song."),
        flag("d6.left"), dest("home"), go(ROOMS.bus),
      ])], [ifDay(17, [unless("d17.light", [say("One look at the lamp with Sam before you go.")], [
        say("Sam locks the room. The lamp remains on behind the door."),
        flag("d17.left"), dest("home"), go(ROOMS.bus),
      ])], [ifDay(21, [unless("d21.ren", [say("Ask Ren about the costume rail before you leave.")], [
        say("The bus stop is just outside PACE."), flag("d21.left"), dest("home"), go(ROOMS.bus),
      ])], [say("You leave PACE by the front doors and catch the bus."), dest("home"), go(ROOMS.bus)])])])]),
    ])])]),
  ],
}

export function scriptFor(id: string): Action[] {
  return SCRIPTS[id] ?? [{ type: "say", text: "You look. December looks back. Nothing else happens." }]
}
