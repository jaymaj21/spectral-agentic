# Create the main window
wm title . "Double-click highlighting"
wm geometry . 800x600
package require uuid;

# Create a text widget
text .text -wrap word -font {Helvetica 12} -yscrollcommand ".scroll set"
scrollbar .scroll -command ".text yview"
pack .scroll -side right -fill y
pack .text -expand 1 -fill both

# Populate the text widget with some sample text
.text insert end "Paste your code here"

proc randTag {} {
set tag "tag[uuid::uuid generate]"
set r [expr {int(rand()*127)+128}]
set g [expr {int(rand()*127)+128}]
set b [expr {int(rand()*127)+128}]
set color [format "#%02x%02x%02x" $r $g $b]
.text tag configure $tag -background $color
return $tag;
}
# Define a procedure to handle double-click events
proc doubleClick {x y} {
  global textWidget
  set index [.text index "@$x,$y"]
  set wordStart [.text index "$index wordstart"]
  set wordEnd [.text index "$index wordend"]
  set word [.text get $wordStart $wordEnd]
  set tag [randTag];
  .text tag remove $tag 1.0 end
  set len [string length $word];
  set index [.text search $word 1.0]
  
 .text tag add $tag $wordStart $wordEnd

  while {$index ne ""} {
     .text tag add $tag $index "$index+${len}c"
     set index [.text search $word "$index+1c" end]
   }
  
}

# Bind the double-click event to the text widget
.text tag configure highlight -background yellow
.text tag raise highlight
bind .text <Double-Button-1> {doubleClick %x %y}

# Start the event loop
tkwait window .