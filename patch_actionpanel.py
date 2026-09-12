import re

with open('src/components/ActionPanel.tsx', 'r') as f:
    content = f.read()

# Add smallBlind to ActionPanelProps
content = content.replace(
    '  potSize: number;\n  onAction',
    '  potSize: number;\n  smallBlind: number;\n  onAction'
)

content = content.replace(
    '  potSize,\n  onAction,',
    '  potSize,\n  smallBlind,\n  onAction,'
)

# Add submitBetAction function
submit_fn = """  const submitBetAction = () => {
    let finalAmount = Math.max(minRaise, Math.min(raiseAmount, maxRaise));
    if (finalAmount < maxRaise) {
      finalAmount = Math.round(finalAmount / smallBlind) * smallBlind;
      finalAmount = Math.max(minRaise, Math.min(finalAmount, maxRaise));
    }
    onAction(finalAmount >= maxRaise ? 'all_in' : (canCheck ? 'bet' : 'raise'), finalAmount);
  };
"""

# Insert it after updateDigitBuffer
content = content.replace(
    '  const updateDigitBuffer = (newBuffer: string) => {\n    setDigitBuffer(newBuffer);\n  };',
    '  const updateDigitBuffer = (newBuffer: string) => {\n    setDigitBuffer(newBuffer);\n  };\n\n' + submit_fn
)

# Replace all inline submission logic with submitBetAction()
content = content.replace(
    """            const finalAmount = Math.max(minRaise, Math.min(raiseAmount, maxRaise));
            onAction(finalAmount >= maxRaise ? 'all_in' : (canCheck ? 'bet' : 'raise'), finalAmount);""",
    "            submitBetAction();"
)

content = content.replace(
    """          const finalAmount = Math.max(minRaise, Math.min(raiseAmount, maxRaise));
          onAction(finalAmount >= maxRaise ? 'all_in' : (canCheck ? 'bet' : 'raise'), finalAmount);""",
    "          submitBetAction();"
)

content = content.replace(
    """            onClick={() => {
              const finalAmount = Math.max(minRaise, Math.min(raiseAmount, maxRaise));
              onAction(finalAmount >= maxRaise ? 'all_in' : (canCheck ? 'bet' : 'raise'), finalAmount);
            }}""",
    """            onClick={submitBetAction}"""
)

# Also update the visual display of the button to show the rounded amount if it's not all in
# Find: ${Math.max(minRaise, Math.min(raiseAmount, maxRaise))}
replace_str = """                ${raiseAmount >= maxRaise ? maxRaise : Math.max(minRaise, Math.round(Math.max(minRaise, Math.min(raiseAmount, maxRaise)) / smallBlind) * smallBlind)}"""
content = content.replace(
    """${Math.max(minRaise, Math.min(raiseAmount, maxRaise))}""",
    replace_str
)

with open('src/components/ActionPanel.tsx', 'w') as f:
    f.write(content)

