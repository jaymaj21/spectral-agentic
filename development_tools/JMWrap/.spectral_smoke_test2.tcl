proc tk_messageBox {args} { return yes }
source spectral_on_barebones.tk
puts "SOURCED"
after 1500 {puts "EXIT"; exit 0}
vwait forever
