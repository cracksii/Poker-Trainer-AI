import eval7
import json
import itertools
from collections import defaultdict
import multiprocessing

def get_notation(c1, c2):
    r1, r2 = c1.rank, c2.rank
    s1, s2 = c1.suit, c2.suit
    ranks = "23456789TcJcQcKcA"
    r1_val, r2_val = 0, 0
    # Map ranks to values to sort
    rank_order = "23456789TJQKA"
    
    r1_idx = rank_order.index(c1.rank)
    r2_idx = rank_order.index(c2.rank)
    
    if r1_idx < r2_idx:
        c1, c2 = c2, c1
    
    notation = f"{c1.rank}{c2.rank}"
    if c1.rank == c2.rank:
        pass
    elif c1.suit == c2.suit:
        notation += "s"
    else:
        notation += "o"
    return notation

deck = [eval7.Card(s) for s in eval7.Deck().cards]

# Create one representative hand for each of the 169 starting hands
hands = {}
for c1, c2 in itertools.combinations(deck, 2):
    notat = get_notation(c1, c2)
    if notat not in hands:
        hands[notat] = [c1, c2]

def eval_hand(args):
    notat, opps = args
    hand = hands[notat]
    hr = eval7.HandRange(notat)
    # simulate for opps
    # eval7.py_evaluate is fast
    # actually eval7 has a hand vs range equity function
    res = eval7.py_hand_vs_range_monte_carlo(hand, [eval7.HandRange("XX")] * opps, [], 50000)
    return (notat, opps, res)

if __name__ == "__main__":
    tasks = []
    for notat in hands:
        for opps in range(1, 9):
            tasks.append((notat, opps))
    
    with multiprocessing.Pool(multiprocessing.cpu_count()) as p:
        results = p.map(eval_hand, tasks)
        
    lut = defaultdict(dict)
    for notat, opps, equity in results:
        lut[notat][opps] = round(equity, 4)
        
    with open('src/analysis/preflopLUT.json', 'w') as f:
        json.dump(lut, f, indent=2)
    
    print("LUT generated.")
