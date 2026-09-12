import re

with open('src/pages/GamePage.tsx', 'r') as f:
    content = f.read()

content = content.replace(
    '''          minRaise={minRaise}
          maxRaise={maxRaise}
          potSize={totalPot}
          onAction={store.handlePlayerAction}''',
    '''          minRaise={minRaise}
          maxRaise={maxRaise}
          potSize={totalPot}
          smallBlind={store.manager?.state.config.blindLevels[store.manager.state.currentLevelIndex].smallBlind || 50}
          onAction={store.handlePlayerAction}'''
)

with open('src/pages/GamePage.tsx', 'w') as f:
    f.write(content)
