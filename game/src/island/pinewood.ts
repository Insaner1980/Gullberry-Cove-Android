/** The same props are composited in world coordinates for the camera, choices and album. */
export function drawMill(pen: CanvasRenderingContext2D, wheel: CanvasImageSource, angle: number): void {
  pen.save()
  pen.translate(251, 539)
  pen.scale(.78, 1)
  for (const x of [23, 12, 0]) {
    pen.save()
    pen.translate(x, -x * .13)
    pen.rotate(angle)
    pen.drawImage(wheel, -71, -71, 142, 142)
    pen.restore()
  }
  pen.restore()
}

export function drawFerry(pen: CanvasRenderingContext2D, ferry: CanvasImageSource, time = 0, arrival = 1): void {
  const x = 952 + 294 * (1 - arrival) ** 2
  const y = 844 + Math.sin(time * 1.7) * 2
  pen.save()
  pen.translate(x, y)
  pen.fillStyle = '#042936aa'
  pen.beginPath()
  pen.ellipse(122, -1, 123, 10, -.03, 0, Math.PI * 2)
  pen.fill()
  pen.rotate(-.045 + Math.sin(time) * .009)
  pen.drawImage(ferry, 0, -117, 244, 122)
  if (arrival > .7) {
    pen.translate(78, -31)
    pen.rotate((1 - arrival) * 4 + .25)
    pen.fillStyle = '#704022'
    pen.fillRect(-94, -4, 97, 13)
    pen.fillStyle = '#e9ad67'
    for (let x = -93; x < 0; x += 8) pen.fillRect(x, -6, 7, 11)
  }
  pen.restore()
}
