function(){var e=this.tree,t=e.focusedItem,n=e.selectedDoms;return n.size>0?Array.from(n).map((function(e){return e.item})):t&&this.tree.isItem(t)?[t.item]:[]}
